"""TikTok flows and the login window gateway, with autotok and Steel replaced (no network)."""
import io
import time
import types

import pytest
from fastapi.testclient import TestClient

from social_service import app as app_module
from social_service import logins, steel, tt, viewer

H = {"X-Internal-Token": "test-token"}


class AutotokError(Exception):
    retryable = False


class UploadError(AutotokError):
    retryable = True


class PublishUncertainError(AutotokError):
    pass


class NotLoggedInError(AutotokError):
    pass


class PublishError(AutotokError):
    pass


class ValidationError(AutotokError, ValueError):
    pass


class LoginError(AutotokError):
    pass


errors = types.SimpleNamespace(AutotokError=AutotokError, UploadError=UploadError, PublishUncertainError=PublishUncertainError,
                               NotLoggedInError=NotLoggedInError, PublishError=PublishError, ValidationError=ValidationError, LoginError=LoginError)


class FakeAccount:
    def __init__(self, name, cookies=None, user_agent=None, proxy=None):
        self.name, self.cookies, self.user_agent, self.proxy = name, cookies or [], user_agent, proxy

    def to_dict(self):
        return {"name": self.name, "cookies": self.cookies, "user_agent": self.user_agent, "proxy": self.proxy}

    @classmethod
    def from_dict(cls, data):
        return cls(data["name"], data.get("cookies"), data.get("user_agent"), data.get("proxy"))

    @classmethod
    def from_session_id(cls, name, session_id, datacenter=None, proxy=None):
        return cls(name, [{"name": "sessionid", "value": session_id}, {"name": "tt-target-idc", "value": datacenter}], None, proxy)


@pytest.fixture(autouse=True)
def fake(monkeypatch, tmp_path):
    state = {"login": None, "upload": None, "check": True, "uploads": []}
    auth = types.SimpleNamespace(open_browser=None)

    def open_login_session(proxy=None, timeout=None, should_stop=None, on_live_url=None):
        if state.get("pass_stop"):
            return state["login"](on_live_url, should_stop)
        return state["login"](on_live_url)
    auth.open_login_session = open_login_session
    autotok = types.SimpleNamespace(Account=FakeAccount)
    monkeypatch.setattr(tt, "_autotok", lambda: (autotok, auth, errors, lambda *a, **k: None))

    class FakeClient:
        def __init__(self, account, proxy):
            self.account, self.proxy = account, proxy

        def check_session(self):
            return state["check"]

        def upload(self, path, caption, **options):
            state["uploads"].append((path, caption, options))
            if state["upload"]:
                raise state["upload"]
            return types.SimpleNamespace(video_id="7311")
    monkeypatch.setattr(tt, "make_client", lambda account, proxy: FakeClient(account, proxy))
    monkeypatch.setattr(steel, "acquire", lambda: True)
    monkeypatch.setattr(steel, "release", lambda: None)
    monkeypatch.setenv("STORAGE_LOCAL_DIR", str(tmp_path))
    monkeypatch.setenv("SOCIAL_SERVICE_TOKEN", "test-token")
    return state


@pytest.fixture
def api():
    return TestClient(app_module.app)


def test_login_through_the_window_then_connected(api, fake):
    gate = {"go": False}

    def login(on_live_url):
        on_live_url("http://steel.invalid/v1/sessions/debug")
        for _ in range(100):
            if gate["go"]:
                break
            time.sleep(0.02)
        return [{"name": "sessionid", "value": "s"}], "UA"
    fake["login"] = login
    first = api.post("/tt/login", json={"username": "@mokultur"}, headers=H).json()
    assert first["state"] == "needs_code" and first["kind"] == "live_view"
    assert first["viewUrl"].startswith("/social-view/") and "steel.invalid" not in first["viewUrl"]
    gate["go"] = True
    done = api.get(f"/tt/login/{first['loginId']}", headers=H).json()
    assert done["state"] == "connected"
    assert done["result"]["account"]["cookies"][0]["name"] == "sessionid"
    assert done["result"]["username"] == "mokultur"


def test_login_timeout_message(api, fake):
    def login(on_live_url):
        raise LoginError("timed out after 600s waiting for TikTok login")
    fake["login"] = login
    body = api.post("/tt/login", json={"username": "m"}, headers=H).json()
    assert body["state"] == "timeout" and "habis" in body["message"]


def test_unwatched_login_is_cancelled(api, fake, monkeypatch):
    monkeypatch.setattr(logins, "ABANDON_SECONDS", 0.2)
    released = []
    monkeypatch.setattr(steel, "release", lambda: released.append(True))

    def login(on_live_url, should_stop):
        on_live_url("http://steel.invalid/v1/sessions/debug")
        for _ in range(200):
            if should_stop():
                raise LoginError("login cancelled")
            time.sleep(0.02)
        return [{"name": "sessionid", "value": "s"}], "UA"
    fake["login"], fake["pass_stop"] = login, True
    first = api.post("/tt/login", json={"username": "m"}, headers=H).json()
    login_id = first["loginId"]
    for _ in range(100):
        item = logins.get(login_id)
        if item is None or item.state == "failed":
            break
        time.sleep(0.02)
    assert item is None or (item.state == "failed" and "dibatalkan" in item.message)
    assert released


def test_viewer_gateway(api, fake, monkeypatch):
    login = logins.create("tiktok")
    login.update(state="needs_code", kind="live_view")
    token = viewer.make_token(login.id)
    html = b"<html><head><title>Steel</title></head><script>const wsUrl = 'ws://steel.invalid/v1/sessions/cast';</script></html>"
    monkeypatch.setattr(viewer.urllib.request, "urlopen", lambda url, timeout=10: io.BytesIO(html))
    page = api.get(f"/social-view/{token}/", headers={"host": "mokusocial.example", "x-forwarded-proto": "https"})
    assert page.status_code == 200
    assert f"wss://mokusocial.example/social-view/{token}/cast" in page.text
    assert "steel.invalid" not in page.text
    assert page.headers["cache-control"] == "no-store" and "frame-ancestors 'self'" in page.headers["content-security-policy"]
    # Tampered, wrong-key and expired tokens, and a login that no longer waits: not found.
    assert api.get(f"/social-view/{token[:-2]}xx/").status_code == 404
    expired = f"{login.id}.{int(time.time()) - 5}"
    assert api.get(f"/social-view/{expired}.{viewer._sign(expired)}/").status_code == 404
    login.update(state="connected", kind="")
    assert api.get(f"/social-view/{token}/").status_code == 404


def test_viewer_never_exposes_the_internal_api(api):
    # The reverse proxy forwards /social-view/* only; even so the internal routes need the token.
    assert api.post("/tt/publish", json={}).status_code == 401


def video(root):
    path = root / "clip.mp4"
    path.write_bytes(b"\x00" * 16)
    return str(path)


def publish(api, root, **extra):
    payload = {"account": {"name": "mokultur", "cookies": []}, "username": "mokultur", "file": video(root), "caption": "Halo #anime", "options": {"visibility": "private", "aiLabel": True}}
    payload.update(extra)
    return api.post("/tt/publish", json=payload, headers=H).json()


def test_published_with_url_and_options(api, fake, tmp_path):
    body = publish(api, tmp_path)
    assert body == {"outcome": "published", "result": {"id": "7311", "url": "https://www.tiktok.com/@mokultur/video/7311"}}
    path, caption, options = fake["uploads"][0]
    assert options == {"visibility": "private", "allow_comment": True, "allow_duet": False, "allow_stitch": False, "ai_label": True}


@pytest.mark.parametrize("exc,outcome,retryable,account", [
    (UploadError("chunk"), "failed", True, None),
    (PublishError("refused"), "failed", False, None),
    (PublishUncertainError("no json"), "uncertain", False, None),
    (NotLoggedInError("expired"), "account", False, "needs_login"),
])
def test_error_mapping(api, fake, tmp_path, exc, outcome, retryable, account):
    fake["upload"] = exc
    body = publish(api, tmp_path)
    assert body["outcome"] == outcome and body["retryable"] is retryable and body.get("accountStatus") == account


def test_import_session_checked(api, fake):
    ok = api.post("/tt/import", json={"username": "m", "sessionId": "abcdefghijkl", "targetIdc": "alisg"}, headers=H).json()
    assert ok["state"] == "connected" and ok["result"]["account"]["cookies"][1]["value"] == "alisg"
    fake["check"] = False
    bad = api.post("/tt/import", json={"username": "m", "sessionId": "abcdefghijkl"}, headers=H).json()
    assert bad["state"] == "failed"


def test_viewer_page_reconnects_dropped_connections():
    page = "<script>ws.onopen = () => {\n x();\n};\nws.onclose = () => {\n y();\n};</script>"
    patched = viewer._with_reconnect(page)
    assert "connectTabWebSocket(pageId)" in patched and "mkRetry:" in patched
    assert viewer._with_reconnect("<p>other player</p>") == "<p>other player</p>"


def test_second_login_waits_for_the_first(api, fake):
    gate = {"go": False}

    def login(on_live_url):
        on_live_url("http://steel.invalid/v1/sessions/debug")
        while not gate["go"]:
            time.sleep(0.02)
        return [{"name": "sessionid", "value": "s"}], "UA"
    fake["login"] = login
    first = api.post("/tt/login", json={"username": "a"}, headers=H).json()
    second = api.post("/tt/login", json={"username": "b"}, headers=H).json()
    assert first["state"] == "needs_code"
    assert second["state"] == "failed" and "sedang dipakai" in second["message"]
    gate["go"] = True
    assert api.get(f"/tt/login/{first['loginId']}", headers=H).json()["state"] == "connected"

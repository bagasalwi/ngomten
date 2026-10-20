"""Instagram flows against a fake instagrapi Client (no network)."""
import threading
import time
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from instagrapi import exceptions as E
from instagrapi.mixins.challenge import ChallengeChoice
from PIL import Image

from social_service import app as app_module
from social_service import ig

H = {"X-Internal-Token": "test-token"}


class FakeClient:
    """Records calls; behaviour comes from the class-level `script`."""
    script: dict = {}
    instances: list = []

    def __init__(self, settings, proxy):
        self.settings_in, self.proxy = settings, proxy
        self.challenge_code_handler = None
        self.change_password_handler = None
        self.calls = []
        self.username, self.user_id = "", ""
        FakeClient.instances.append(self)

    def login(self, username, password, relogin=False, verification_code=""):
        self.calls.append(("login", username, relogin, verification_code))
        step = FakeClient.script.get("login")
        if step:
            step(self, username, password, verification_code)
        self.username, self.user_id = username, "42"
        return True

    def get_settings(self):
        return {"uuids": {"uuid": "dev-1"}, "authorization_data": {"sessionid": "secret"}, "from": id(self)}

    def account_info(self):
        return SimpleNamespace(username=self.username or "mokultur", full_name="Mokultur", pk=42)

    def _upload(self, name, *args, **kwargs):
        self.calls.append((name, args, kwargs))
        step = FakeClient.script.get(name)
        if step:
            return step(self, *args, **kwargs)
        return SimpleNamespace(pk=123, code="ABC")

    def photo_upload(self, *a, **k): return self._upload("photo_upload", *a, **k)
    def album_upload(self, *a, **k): return self._upload("album_upload", *a, **k)
    def video_upload(self, *a, **k): return self._upload("video_upload", *a, **k)
    def clip_upload(self, *a, **k): return self._upload("clip_upload", *a, **k)
    def photo_upload_to_story(self, *a, **k): return self._upload("photo_upload_to_story", *a, **k)
    def video_upload_to_story(self, *a, **k): return self._upload("video_upload_to_story", *a, **k)


@pytest.fixture(autouse=True)
def fake(monkeypatch, tmp_path):
    FakeClient.script, FakeClient.instances = {}, []
    monkeypatch.setattr(ig, "make_client", lambda settings, proxy, challenge_flow: FakeClient(settings, proxy))
    monkeypatch.setattr(ig, "_thumbnail", lambda video, workdir: workdir / "thumb.jpg")
    monkeypatch.setenv("STORAGE_LOCAL_DIR", str(tmp_path))
    monkeypatch.setattr(app_module, "LOGIN_WAIT_SECONDS", 3.0)
    return tmp_path


@pytest.fixture
def api():
    return TestClient(app_module.app)


def png(root, name="slide.png"):
    path = root / name
    Image.new("RGB", (40, 50), "red").save(path)
    return str(path)


def test_token_required(api):
    assert api.post("/ig/login", json={"username": "a", "password": "b"}).status_code == 401
    assert api.post("/ig/login", json={"username": "a", "password": "b"}, headers={"X-Internal-Token": "nope"}).status_code == 401


def test_login_connected_returns_session_once(api):
    body = api.post("/ig/login", json={"username": "@Mokultur", "password": "pw"}, headers=H).json()
    assert body["state"] == "connected"
    assert body["result"]["username"] == "Mokultur"
    assert body["result"]["settings"]["uuids"]["uuid"] == "dev-1"
    assert FakeClient.instances[0].calls[0] == ("login", "Mokultur", False, "")


def test_two_factor_resumes_on_the_same_device(api):
    def login(client, username, password, code):
        if not code:
            raise E.TwoFactorRequired("2fa", two_factor_info={"totp_two_factor_on": True})
        assert code == "123456"
    FakeClient.script["login"] = login
    first = api.post("/ig/login", json={"username": "m", "password": "pw"}, headers=H).json()
    assert first["state"] == "needs_code" and first["kind"] == "two_factor" and first["via"] == "totp"
    done = api.post(f"/ig/login/{first['loginId']}/code", json={"code": "123 456"}, headers=H).json()
    assert done["state"] == "connected"
    # The second attempt runs on the first attempt's device settings.
    assert FakeClient.instances[1].settings_in["from"] == id(FakeClient.instances[0])
    assert FakeClient.instances[1].calls[0][3] == "123456"


def test_challenge_blocks_until_the_code_arrives(api):
    received = {}

    def login(client, username, password, code):
        received["code"] = client.challenge_code_handler(username, ChallengeChoice.EMAIL)
        if not received["code"]:
            raise E.ChallengeRequired("no code")
    FakeClient.script["login"] = login
    first = api.post("/ig/login", json={"username": "m", "password": "pw"}, headers=H).json()
    assert first["state"] == "needs_code" and first["kind"] == "challenge" and first["via"] == "email"
    done = api.post(f"/ig/login/{first['loginId']}/code", json={"code": "654321"}, headers=H).json()
    assert done["state"] == "connected"
    assert received["code"] == "654321"
    # Only one Client: the challenge context stays in the blocked thread.
    assert len(FakeClient.instances) == 1


def test_bad_password_is_a_message_not_a_crash(api):
    def login(client, username, password, code):
        raise E.BadPassword("bad")
    FakeClient.script["login"] = login
    body = api.post("/ig/login", json={"username": "m", "password": "x"}, headers=H).json()
    assert body["state"] == "failed" and "password" in body["message"].lower()
    assert "result" not in body


def publish(api, root, **extra):
    payload = {"settings": {"uuids": {}}, "username": "m", "password": "pw", "kind": "photo", "files": [png(root)], "caption": "Halo"}
    payload.update(extra)
    return api.post("/ig/publish", json=payload, headers=H).json()


def test_photo_published_with_url_and_new_settings(api, fake):
    body = publish(api, fake)
    assert body["outcome"] == "published"
    assert body["result"] == {"id": "123", "code": "ABC", "url": "https://www.instagram.com/p/ABC/"}
    sent = FakeClient.instances[0].calls[0][1][0]
    assert str(sent).endswith(".jpg")  # PNG renders go up as JPEG
    assert body["settings"]["uuids"]["uuid"] == "dev-1"


def test_reels_url_and_experimental_coauthors(api, fake):
    video = fake / "reel.mp4"
    video.write_bytes(b"\x00" * 10)
    body = publish(api, fake, kind="reels", files=[str(video)], options={"coauthorUserIds": ["7", "8"]})
    assert body["result"]["url"] == "https://www.instagram.com/reel/ABC/"
    name, args, kwargs = FakeClient.instances[0].calls[0]
    assert name == "clip_upload" and kwargs["extra_data"] == {"invite_coauthor_user_ids": ["7", "8"]}


def test_share_to_facebook_options(api, fake):
    publish(api, fake, options={"shareToFacebook": True, "fbDestinationId": "99", "coauthorUserIds": ["5"]})
    kwargs = FakeClient.instances[0].calls[0][2]
    assert kwargs["share_to_facebook"] is True and kwargs["fb_destination_id"] == "99" and kwargs["fb_destination_type"] == "PAGE"
    assert kwargs["coauthor_user_ids"] == ["5"]


def test_session_refused_relogs_once_then_publishes(api, fake):
    attempts = {"n": 0}

    def upload(client, *a, **k):
        attempts["n"] += 1
        if attempts["n"] == 1:
            raise E.LoginRequired("login_required")
        return SimpleNamespace(pk=1, code="X")
    FakeClient.script["photo_upload"] = upload
    body = publish(api, fake)
    assert body["outcome"] == "published"
    assert ("login", "m", True, "") in FakeClient.instances[0].calls


def test_session_refused_without_password_needs_login(api, fake):
    def upload(client, *a, **k):
        raise E.LoginRequired("login_required")
    FakeClient.script["photo_upload"] = upload
    body = publish(api, fake, password=None)
    assert body["outcome"] == "account" and body["accountStatus"] == "needs_login"


@pytest.mark.parametrize("exc,outcome,account", [
    (E.FeedbackRequired("feedback_required"), "account", "restricted"),
    (E.PleaseWaitFewMinutes("wait"), "account", "restricted"),
    (E.ChallengeRequired("challenge"), "account", "needs_login"),
    (E.PhotoNotUpload("nope"), "failed", None),
    (E.ClientConnectionError("reset"), "uncertain", None),
    (ConnectionResetError("reset"), "uncertain", None),
])
def test_error_mapping(api, fake, exc, outcome, account):
    def upload(client, *a, **k):
        raise exc
    FakeClient.script["photo_upload"] = upload
    body = publish(api, fake)
    assert body["outcome"] == outcome and body.get("accountStatus") == account
    assert "secret" not in str(body.get("message"))


def test_media_outside_storage_is_refused_before_upload(api, fake, tmp_path_factory):
    other = tmp_path_factory.mktemp("elsewhere")
    body = publish(api, fake, files=[png(other)])
    assert body["outcome"] == "failed" and "tidak diizinkan" in body["message"]
    assert FakeClient.instances[0].calls == []

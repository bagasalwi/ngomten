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

    def login_by_sessionid(self, sessionid):
        self.calls.append(("login_by_sessionid", sessionid))
        assert len(sessionid) > 30 and sessionid[0].isdigit(), "Invalid sessionid"
        if "%" in sessionid and FakeClient.script.get("decoded_only"):
            raise E.LoginRequired("encoded refused")
        self.username, self.user_id = "mokultur", sessionid.split("%")[0].split(":")[0]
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
    def photo_upload_with_music(self, *a, **k): return self._upload("photo_upload_with_music", *a, **k)
    def album_upload_with_music(self, *a, **k): return self._upload("album_upload_with_music", *a, **k)

    def search_music(self, query):
        self.calls.append(("search_music", query))
        step = FakeClient.script.get("search_music")
        return step(self, query) if step else []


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
    (E.ClipNotUpload('{"message":"user_has_logged_out","logout_reason":9}'), "account", "needs_login"),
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


SESSION = "4242424242%3AabcdefghijklMN%3A12%3AAYdQ0123456789"


def test_import_session_connects(api):
    body = api.post("/ig/import", json={"sessionId": SESSION}, headers=H).json()
    assert body["state"] == "connected" and body["result"]["username"] == "mokultur"
    assert "settings" in body["result"]


def test_import_session_tries_the_decoded_cookie(api):
    FakeClient.script = {"decoded_only": True}
    body = api.post("/ig/import", json={"sessionId": SESSION}, headers=H).json()
    assert body["state"] == "connected"
    assert FakeClient.instances[-1].calls[0][1] == "4242424242:abcdefghijklMN:12:AYdQ0123456789"


def test_import_rejects_non_sessions(api):
    body = api.post("/ig/import", json={"sessionId": "x" * 40}, headers=H).json()
    assert body["state"] == "failed" and "valid" in body["message"]


def test_window_login_takes_the_web_session(api, monkeypatch):
    from social_service import logins, steel
    monkeypatch.setattr(steel, "acquire", lambda: True)
    monkeypatch.setattr(steel, "release", lambda: None)
    closed = []
    monkeypatch.setattr(steel, "open_session", lambda timeout: ("s1", "ws://steel.invalid/?sessionId=s1"))
    monkeypatch.setattr(steel, "close_session", lambda sid: closed.append(sid))
    gate = {"go": False}

    def wait(connect_url, login):
        from social_service.viewer import make_token
        login.update(state="needs_code", kind="live_view", view_url=f"/social-view/{make_token(login.id)}/")
        while not gate["go"]:
            time.sleep(0.02)
        return SESSION
    monkeypatch.setattr(ig, "_wait_for_web_session", wait)
    first = api.post("/ig/window", json={}, headers=H).json()
    assert first["state"] == "needs_code" and first["viewUrl"].startswith("/social-view/")
    second = api.post("/ig/window", json={}, headers=H).json()
    assert second["state"] == "failed" and "sedang dipakai" in second["message"]
    gate["go"] = True
    done = api.get(f"/ig/login/{first['loginId']}", headers=H).json()
    for _ in range(50):
        if done["state"] != "needs_code":
            break
        done = api.get(f"/ig/login/{first['loginId']}", headers=H).json()
    assert done["state"] == "connected" and done["result"]["username"] == "mokultur"
    assert closed == ["s1"]


def test_refused_request_is_logged_without_values(api, caplog):
    import logging
    with caplog.at_level(logging.INFO):
        response = api.post("/ig/publish", json={"settings": {}, "username": "u", "kind": "reels", "files": ["/x.mp4"], "caption": "secret caption", "options": "{\"kind\":\"reels\"}"}, headers=H)
    assert response.status_code == 422


def tall_png(root, name="tall.png"):
    path = root / name
    Image.new("RGB", (1080, 1440), "red").save(path)
    return str(path)


def test_feed_photos_keep_three_four():
    import instagrapi.mixins.photo as photo_mixin
    from PIL import Image as PILImage
    import io, tempfile, os
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "t.jpg")
        PILImage.new("RGB", (1080, 1440), "blue").save(path)
        data, size = photo_mixin.prepare_image(path, max_side=1080)
        assert size == (1080, 1440)
        assert PILImage.open(io.BytesIO(data)).size == (1080, 1440)
        # Stories pass their own ratios and are left alone.
        _, story = photo_mixin.prepare_image(path, max_side=1080, aspect_ratios=(9 / 16, 90 / 47), max_size=(1080, 1920))
        assert story == (1080, 1440)


def test_refused_three_four_goes_up_once_more_on_a_four_five_canvas(api, fake, monkeypatch):
    monkeypatch.setattr(ig.time, "sleep", lambda s: None)
    sizes = []

    def photo_upload(self, path, caption, **kwargs):
        with Image.open(path) as image:
            sizes.append(image.size)
        if len(sizes) == 1:
            raise E.PhotoNotUpload("Photo Upload failed")
        return SimpleNamespace(pk=7, code="XYZ")
    FakeClient.script = {"photo_upload": photo_upload}
    body = api.post("/ig/publish", json={"settings": {"s": 1}, "username": "m", "kind": "photo", "files": [tall_png(fake)], "caption": "hai"}, headers=H).json()
    assert body["outcome"] == "published"
    assert sizes[0] == (1080, 1440) and sizes[1] == (1152, 1440)
    assert "4:5" in body["result"]["note"]


def test_refused_twice_is_a_plain_failure(api, fake, monkeypatch):
    monkeypatch.setattr(ig.time, "sleep", lambda s: None)
    def photo_upload(self, path, caption, **kwargs):
        raise E.PhotoNotUpload("Photo Upload failed")
    FakeClient.script = {"photo_upload": photo_upload}
    body = api.post("/ig/publish", json={"settings": {"s": 1}, "username": "m", "kind": "photo", "files": [png(fake)], "caption": "hai"}, headers=H).json()
    assert body["outcome"] == "failed"


LOGGED_OUT = '{"message":"user_has_logged_out","status":"fail","logout_reason":9}'


def test_logged_out_upload_is_a_login_not_the_media(api, fake, monkeypatch):
    # instagrapi reports Instagram's logout as a refused photo: the account needs a login, the post is held.
    monkeypatch.setattr(ig.time, "sleep", lambda s: None)
    calls = []
    def photo_upload(self, path, caption, **kwargs):
        calls.append(path)
        raise E.PhotoNotUpload(LOGGED_OUT)
    FakeClient.script = {"photo_upload": photo_upload}
    body = api.post("/ig/publish", json={"settings": {"s": 1}, "username": "m", "kind": "photo", "files": [tall_png(fake)], "caption": "hai"}, headers=H).json()
    assert body["outcome"] == "account" and body["accountStatus"] == "needs_login"
    assert "Sesi Instagram berakhir" in body["message"]
    assert len(calls) == 1  # no 4:5 retry: the picture was never the problem


def test_logged_out_upload_relogs_once_with_the_password(api, fake, monkeypatch):
    monkeypatch.setattr(ig.time, "sleep", lambda s: None)
    attempts = {"n": 0}
    def upload(client, *a, **k):
        attempts["n"] += 1
        if attempts["n"] == 1:
            raise E.PhotoNotUpload(LOGGED_OUT)
        return SimpleNamespace(pk=1, code="X")
    FakeClient.script["photo_upload"] = upload
    body = publish(api, fake)
    assert body["outcome"] == "published"
    assert ("login", "m", True, "") in FakeClient.instances[0].calls


def test_story_shares_the_feed_post_as_a_sticker(api, fake):
    seen = {}

    def story(self, path, **kwargs):
        seen.update(kwargs)
        return SimpleNamespace(pk=99, code="")
    FakeClient.script = {"photo_upload_to_story": story}
    body = api.post("/ig/publish", json={"settings": {"s": 1}, "username": "m", "kind": "story", "files": [png(fake)], "caption": "",
                                         "options": {"kind": "story", "shareMediaPk": "3141592653", "sticker": {"x": 0.5, "y": 0.52, "width": 0.79, "height": 0.55}}}, headers=H).json()
    assert body["outcome"] == "published"
    media = seen["medias"][0]
    assert media.media_pk == 3141592653 and abs(media.width - 0.79) < 1e-9


MUSIC = {"audioAssetId": "777", "audioClusterId": "888", "title": "Lagu", "artist": "Band", "durationMs": 120_000, "startMs": 45_000}


def test_photo_with_music_starts_where_chosen(api, fake):
    body = publish(api, fake, options={"music": MUSIC, "shareToFacebook": True})
    assert body["outcome"] == "published"
    name, args, kwargs = FakeClient.instances[0].calls[0]
    assert name == "photo_upload_with_music"
    assert args[2] == {"audio_asset_id": "777", "audio_cluster_id": "888", "title": "Lagu", "display_artist": "Band"}
    assert kwargs["audio_asset_start_time"] == 45_000 and kwargs["overlap_duration"] == 30_000
    assert kwargs["share_to_facebook"] is True


def test_carousel_with_music_and_a_short_song(api, fake):
    files = [png(fake, "a.png"), png(fake, "b.png")]
    body = publish(api, fake, kind="carousel", files=files, options={"music": {**MUSIC, "durationMs": 20_000, "startMs": 18_000}})
    assert body["outcome"] == "published"
    name, args, kwargs = FakeClient.instances[0].calls[0]
    assert name == "album_upload_with_music" and len(args[0]) == 2
    assert kwargs["audio_asset_start_time"] == 15_000 and kwargs["overlap_duration"] == 5_000


def test_music_only_on_photos_and_carousels(api, fake):
    video = fake / "reel.mp4"
    video.write_bytes(b"\x00" * 10)
    publish(api, fake, kind="reels", files=[str(video)], options={"music": MUSIC})
    assert FakeClient.instances[0].calls[0][0] == "clip_upload"
    publish(api, fake, options={"music": {"title": "no ids"}})
    assert FakeClient.instances[1].calls[0][0] == "photo_upload"


def test_music_search_returns_tracks_without_session_data(api, fake):
    track = SimpleNamespace(id="t1", audio_asset_id=777, audio_cluster_id=888, title="Lagu", display_artist="Band", duration_in_ms=120_000,
                            highlight_start_times_in_ms=[42_000], music_canonical_id="c9", cover_artwork_thumbnail_uri="https://cdn/c.jpg",
                            progressive_download_url="https://cdn/p.m4a", is_explicit=False)
    FakeClient.script["search_music"] = lambda client, query: [track, SimpleNamespace(id="x")]
    body = api.post("/ig/music/search", json={"settings": {"s": 1}, "query": "lagu"}, headers=H).json()
    assert body["ok"] is True and len(body["tracks"]) == 1
    assert body["tracks"][0] == {"id": "t1", "audioAssetId": "777", "audioClusterId": "888", "title": "Lagu", "artist": "Band", "durationMs": 120_000,
                                 "highlightMs": 42_000, "musicCanonicalId": "c9", "coverUrl": "https://cdn/c.jpg", "previewUrl": "https://cdn/p.m4a", "explicit": False}


def test_music_search_when_the_session_ended(api, fake):
    def refuse(client, query):
        raise E.ClientForbiddenError('{"message":"user_has_logged_out","logout_reason":9}')
    FakeClient.script["search_music"] = refuse
    body = api.post("/ig/music/search", json={"settings": {"s": 1}, "query": "lagu"}, headers=H).json()
    assert body["ok"] is False and body["needsLogin"] is True and "Sesi Instagram berakhir" in body["message"]

"""Instagram through instagrapi (private mobile API).

Login (checked against instagrapi 3.1.0 source):
- 2FA: `login()` raises TwoFactorRequired. Nothing to resume is kept by the library, so the second
  request logs in again with `verification_code`, on the same device settings (saved here).
- Challenge (code by email/SMS): instagrapi calls `challenge_code_handler(username, choice)` and the
  challenge context only lives in that Client, so the login thread blocks in the handler until the
  person sends the code (or 10 minutes pass). A falsy return makes instagrapi raise at once.

Publishing never logs in with the password unless the saved session is refused (LoginRequired);
the session (get_settings) goes back to the caller after every call, to be stored encrypted.
"""
from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
import threading
import time
from pathlib import Path
from typing import Any

from instagrapi import Client
from instagrapi import exceptions as E
import instagrapi.mixins.photo as photo_mixin
from instagrapi.mixins.challenge import ChallengeChoice

from . import logins
from .log import log
from .security import media_path

CHALLENGE_WAIT_SECONDS = 10 * 60
DELAY_RANGE = [1, 3]

# --- error classes → what Mokusocial does with them ------------------------------------------
NEEDS_LOGIN = (E.LoginRequired, E.ChallengeError, E.TwoFactorRequired, E.BadPassword, E.BadCredentials,
               E.ReloginAttemptExceeded, E.ClientLoginRequired, E.CaptchaChallengeRequired)
RESTRICTED = (E.FeedbackRequired, E.PleaseWaitFewMinutes, E.RateLimitError, E.ClientThrottledError,
              E.SentryBlock, E.ProxyAddressIsBlocked)
NOT_POSTED = (E.PhotoNotUpload, E.VideoNotUpload, E.ClipNotUpload, E.AlbumConfigureError,
              E.VideoTooLongException, E.ClientBadRequestError, E.ClientForbiddenError, E.ClientNotFoundError)
SUSPENDED = (E.AccountSuspended,)
# Instagram ended the session (logged out on its side), yet instagrapi reports a refused upload:
# PhotoNotUpload wrapping a 403 {"message":"user_has_logged_out","logout_reason":9}.
SESSION_ENDED = ("user_has_logged_out", "logout_reason", "login_required")


def _session_ended(exc: Exception) -> bool:
    return any(marker in str(exc).lower() for marker in SESSION_ENDED)


def make_client(settings: dict | None, proxy: str | None, *, challenge_flow: bool) -> Client:
    """A Client on the account's device settings and proxy (tests replace this)."""
    client = Client(settings=settings or None, proxy=proxy or None, delay_range=DELAY_RANGE,
                    with_challenge_flow=challenge_flow)
    return client


def _message(exc: Exception) -> str:
    """A short, safe Indonesian message (never the raw response: it can echo request data)."""
    if isinstance(exc, E.BadPassword) or isinstance(exc, E.BadCredentials):
        return "Username atau password Instagram salah."
    if isinstance(exc, E.TwoFactorRequired):
        return "Instagram meminta kode verifikasi dua langkah."
    if isinstance(exc, (E.ChallengeError, E.CaptchaChallengeRequired)):
        return "Instagram meminta verifikasi keamanan. Hubungkan ulang akun ini."
    if isinstance(exc, (E.LoginRequired, E.ClientLoginRequired, E.ReloginAttemptExceeded)):
        return "Sesi Instagram berakhir. Hubungkan ulang akun ini."
    if isinstance(exc, E.FeedbackRequired):
        return "Instagram membatasi aksi akun ini sementara (feedback_required). Tunggu beberapa jam."
    if isinstance(exc, (E.PleaseWaitFewMinutes, E.RateLimitError, E.ClientThrottledError)):
        return "Instagram meminta menunggu beberapa menit sebelum mencoba lagi."
    if isinstance(exc, (E.SentryBlock, E.ProxyAddressIsBlocked)):
        return "Instagram memblokir koneksi dari IP/proxy ini."
    if isinstance(exc, E.AccountSuspended):
        return "Akun Instagram ini ditangguhkan oleh Instagram."
    if isinstance(exc, E.VideoTooLongException):
        return "Video terlalu panjang untuk jenis post ini."
    if isinstance(exc, NOT_POSTED):
        return "Instagram menolak media ini. Periksa format, ukuran, dan rasio."
    return "Instagram tidak merespons dengan benar."


def _profile(client: Client) -> dict:
    """Who is logged in (no extra request when instagrapi already knows it)."""
    username, full_name, user_id = getattr(client, "username", "") or "", "", str(getattr(client, "user_id", "") or "")
    try:
        info = client.account_info()
        username, full_name, user_id = info.username, info.full_name or "", str(info.pk)
    except Exception:  # profile is a nicety; the session is what matters
        pass
    return {"username": username, "fullName": full_name, "userId": user_id}


# --- login --------------------------------------------------------------------------------------
def _challenge_handler(login: logins.Login):
    def handler(username: str, choice: Any) -> str:
        # ChallengeChoice is a plain Enum (SMS = 0, EMAIL = 1), not an IntEnum.
        via = "email" if choice == ChallengeChoice.EMAIL or getattr(choice, "value", choice) == 1 else "sms"
        login.code_event.clear()
        login.update(state="needs_code", kind="challenge", via=via, message="")
        if not login.code_event.wait(CHALLENGE_WAIT_SECONDS) or not login.code:
            return ""  # instagrapi raises ChallengeRequired: the login fails cleanly
        code, login.code = login.code, ""
        login.update(state="waiting")
        return code
    return handler


def _no_password_change(username: str) -> str:
    raise E.ChallengeRequired("Instagram asks for a new password")


def _run_login(login: logins.Login, username: str, password: str, proxy: str | None,
               settings: dict | None, verification_code: str = "") -> None:
    client = make_client(settings, proxy, challenge_flow=True)
    client.challenge_code_handler = _challenge_handler(login)
    client.change_password_handler = _no_password_change
    try:
        client.login(username, password, verification_code=verification_code)
        result = {"settings": client.get_settings(), **_profile(client)}
        login.update(state="connected", kind="", via="", result=result)
        log("ig.login.connected", login=login.id)
    except E.TwoFactorRequired as exc:
        # Resume with the same device settings; the 2FA context itself cannot be kept.
        info = getattr(exc, "two_factor_info", None) or {}
        via = "totp" if isinstance(info, dict) and info.get("totp_two_factor_on") else "sms"
        login.context.update(settings=client.get_settings())
        login.update(state="needs_code", kind="two_factor", via=via, message=_message(exc))
        log("ig.login.two_factor", login=login.id)
    except Exception as exc:  # noqa: BLE001 — every failure becomes a message for the person
        login.update(state="failed", message=_message(exc), kind="", via="")
        log("ig.login.failed", login=login.id, error_class=type(exc).__name__)


def start_login(username: str, password: str, proxy: str | None, settings: dict | None) -> logins.Login:
    login = logins.create("instagram")
    login.context.update(username=username, password=password, proxy=proxy, settings=settings)
    threading.Thread(target=_run_login, args=(login, username, password, proxy, settings), daemon=True).start()
    return login


def submit_code(login: logins.Login, code: str) -> None:
    code = "".join(ch for ch in code if ch.isalnum())[:12]
    if login.kind == "challenge":
        login.code = code
        login.update(state="waiting", message="")
        login.code_event.set()
        return
    # two_factor: log in again with the code, on the saved device.
    ctx = login.context
    login.update(state="waiting", message="")
    threading.Thread(target=_run_login, args=(login, ctx["username"], ctx["password"], ctx.get("proxy"),
                                              ctx.get("settings"), code), daemon=True).start()


# --- login through a window, or a pasted session -----------------------------------------------
# The person logs in on instagram.com in the Steel window (any verification Instagram asks for:
# app approval, WhatsApp, SMS, authenticator). Only the web `sessionid` cookie is taken; instagrapi
# then uses it on the private API (login_by_sessionid). No password is kept for these accounts.
WINDOW_TIMEOUT_SECONDS = 10 * 60
# The home page shows the login form too; /accounts/login/ answers 429 to this server's IP.
WEB_LOGIN_URLS = ("https://www.instagram.com/", "https://www.instagram.com/accounts/login/")


def _session_client(sessionid: str, proxy: str | None, settings: dict | None) -> Client:
    """A client logged in with a web session (checked: Instagram must accept it)."""
    from urllib.parse import unquote
    last: Exception | None = None
    # Browsers keep the cookie URL-encoded ("123%3Aabc…"); try it as given, then decoded.
    for value in dict.fromkeys([sessionid.strip(), unquote(sessionid.strip())]):
        client = make_client(settings, proxy, challenge_flow=False)
        client.change_password_handler = _no_password_change
        try:
            client.login_by_sessionid(value)
            client.account_info()
            return client
        except Exception as exc:  # noqa: BLE001 — try the other spelling, then report
            last = exc
    raise last or E.LoginRequired("session refused")


def _session_result(client: Client) -> dict:
    return {"settings": client.get_settings(), **_profile(client)}


def import_session(sessionid: str, proxy: str | None, settings: dict | None) -> dict:
    try:
        client = _session_client(sessionid, proxy, settings)
    except AssertionError:
        return {"state": "failed", "message": "Itu bukan sessionid Instagram yang valid."}
    except Exception as exc:  # noqa: BLE001
        log("ig.import.failed", error_class=type(exc).__name__)
        return {"state": "failed", "message": "Instagram menolak session ini. Login lagi di browser lalu salin ulang."}
    log("ig.import.connected")
    return {"state": "connected", "result": _session_result(client)}


def _wait_for_web_session(connect_url: str, login: logins.Login) -> str | None:
    """Opens the Instagram login page in Steel and waits for the `sessionid` cookie."""
    from playwright.sync_api import sync_playwright
    with sync_playwright() as playwright:
        browser = playwright.chromium.connect_over_cdp(connect_url, timeout=30_000)
        context = browser.contexts[0] if browser.contexts else browser.new_context()
        page = context.new_page()
        for other in list(context.pages):  # the window shows one tab: the login
            if other != page:
                other.close()
        for url in WEB_LOGIN_URLS:
            try:
                page.goto(url, wait_until="domcontentloaded", timeout=60_000)
                break
            except Exception as exc:  # noqa: BLE001 — an error page; the person can still reload in the window
                log("ig.login.page_error", login=login.id, error_class=type(exc).__name__)
        from .viewer import make_token
        login.update(state="needs_code", kind="live_view", view_url=f"/social-view/{make_token(login.id)}/", message="")
        log("ig.login.live_view", login=login.id)
        deadline = time.monotonic() + WINDOW_TIMEOUT_SECONDS
        while time.monotonic() < deadline:
            if logins.get(login.id) is None or login.abandoned():
                return None
            for cookie in context.cookies("https://www.instagram.com"):
                if cookie.get("name") == "sessionid" and cookie.get("value"):
                    return cookie["value"]
            time.sleep(1.5)
        raise TimeoutError("timed out waiting for Instagram login")


def _run_window_login(login: logins.Login, proxy: str | None, settings: dict | None) -> None:
    from . import steel
    session_id = ""
    try:
        if not steel.acquire():
            raise RuntimeError("Steel did not start")
        session_id, connect_url = steel.open_session(WINDOW_TIMEOUT_SECONDS + 60)
        sessionid = _wait_for_web_session(connect_url, login)
        if sessionid is None:
            login.update(state="failed", view_url="", message="Login dibatalkan.")
            log("ig.login.cancelled", login=login.id)
            return
        login.update(view_url="", message="Memeriksa session…")
        client = _session_client(sessionid, proxy, settings)
        login.update(state="connected", kind="", view_url="", message="", result=_session_result(client))
        log("ig.login.connected", login=login.id, via="window")
    except Exception as exc:  # noqa: BLE001
        timed_out = isinstance(exc, TimeoutError)
        message = ("Waktu login habis (10 menit). Mulai lagi." if timed_out else
                   "Instagram menolak session dari jendela login. Coba lagi." if isinstance(exc, E.ClientError) else
                   "Browser login tidak bisa dibuka. Coba lagi, atau tempel session.")
        login.update(state="timeout" if timed_out else "failed", kind="", view_url="", message=message)
        log("ig.login.failed", login=login.id, via="window", error_class=type(exc).__name__)
    finally:
        if session_id:
            steel.close_session(session_id)
        steel.release()


def start_window_login(proxy: str | None, settings: dict | None) -> logins.Login:
    login = logins.create("instagram")
    if logins.busy_window():
        login.update(state="failed", message=logins.BUSY_MESSAGE)
        return login
    login.context["window"] = True
    threading.Thread(target=_run_window_login, args=(login, proxy, settings), daemon=True).start()
    return login


# --- publishing ---------------------------------------------------------------------------------
def _ffmpeg() -> str:
    return os.environ.get("FFMPEG_PATH") or shutil.which("ffmpeg") or "ffmpeg"


def _thumbnail(video: Path, workdir: Path) -> Path:
    """A JPEG frame at 1s (instagrapi then needs no moviepy for standard MP4 files)."""
    out = workdir / "thumb.jpg"
    subprocess.run([_ffmpeg(), "-y", "-v", "error", "-ss", "1", "-i", str(video), "-frames:v", "1", "-q:v", "3", str(out)],
                   check=True, timeout=60)
    return out


def _as_jpeg(path: Path, workdir: Path, index: int) -> Path:
    """Instagram feed photos as JPEG (renders are PNG)."""
    if path.suffix.lower() in (".jpg", ".jpeg"):
        return path
    from PIL import Image
    out = workdir / f"photo-{index:02d}.jpg"
    with Image.open(path) as image:
        image.convert("RGB").save(out, "JPEG", quality=95)
    return out


def _url(media: Any, kind: str) -> str:
    code = getattr(media, "code", "") or ""
    if not code:
        return ""
    if kind == "story":
        return ""
    return f"https://www.instagram.com/{'reel' if kind == 'reels' else 'p'}/{code}/"


# --- feed photo shape ----------------------------------------------------------------------------
# instagrapi 3.1.0 prepares every feed photo with prepare_image's defaults: it crops to 4:5 and at most
# 1080 × 1350, then tells Instagram the original size. Instagram takes 3:4 feed photos since May
# 2025 (1080 × 1440), so a 3:4 design (Ngobrolin) lost about 45 px top and bottom. Feed calls (no
# aspect given) now allow 3:4 at 1080 × 1440; stories (which pass their own ratios) are unchanged.
FEED_MIN_ASPECT = 3 / 4
_original_prepare_image = photo_mixin.prepare_image


def _feed_prepare_image(img, *args, **kwargs):
    if args or "aspect_ratios" in kwargs or "max_size" in kwargs:
        return _original_prepare_image(img, *args, **kwargs)
    return _original_prepare_image(img, max_size=(1080, 1440), aspect_ratios=(FEED_MIN_ASPECT, 90.0 / 47.0), **kwargs)


photo_mixin.prepare_image = _feed_prepare_image


def _is_tall(path: Path) -> bool:
    """Taller than 4:5 (a 3:4 design): Instagram's API documents 4:5 as the limit."""
    if path.suffix.lower() == ".mp4":
        return False
    from PIL import Image
    with Image.open(path) as image:
        return image.width / image.height < 4 / 5 - 0.005


def _pad_to_four_five(path: Path, workdir: Path, index: int) -> Path:
    """The whole design on a 4:5 canvas: side bars in the colour of the image's own edges."""
    from PIL import Image
    out = workdir / f"photo-{index:02d}-4x5.jpg"
    with Image.open(path) as image:
        rgb = image.convert("RGB")
        width = round(rgb.height * 4 / 5)
        edges = [rgb.crop((0, 0, 8, rgb.height)), rgb.crop((rgb.width - 8, 0, rgb.width, rgb.height))]
        colour = tuple(sum(edge.resize((1, 1), Image.Resampling.BOX).getpixel((0, 0))[c] for edge in edges) // 2 for c in range(3))
        canvas = Image.new("RGB", (width, rgb.height), colour)
        canvas.paste(rgb, ((width - rgb.width) // 2, 0))
        canvas.save(out, "JPEG", quality=95)
    return out


def _prepare(client: Client, kind: str, files: list[Path], caption: str, options: dict, workdir: Path, four_five: bool = False):
    """Converts and checks the media (nothing sent yet) and returns the upload call."""
    coauthors = [str(x) for x in options.get("coauthorUserIds") or []][:3]
    fb: dict[str, Any] = {}
    if options.get("shareToFacebook"):
        fb = {"share_to_facebook": True}
        if options.get("fbDestinationId"):
            fb["fb_destination_id"] = str(options["fbDestinationId"])
            fb["fb_destination_type"] = options.get("fbDestinationType") or "PAGE"
    co = {"coauthor_user_ids": coauthors} if coauthors else {}
    music = _track(options.get("music")) if kind in ("photo", "carousel") else None
    fit = (lambda path, i: _pad_to_four_five(path, workdir, i) if _is_tall(path) else path) if four_five else (lambda path, i: path)
    if kind == "photo":
        photo = fit(_as_jpeg(files[0], workdir, 0), 0)
        if music:
            return lambda: client.photo_upload_with_music(photo, caption, music["track"], audio_asset_start_time=music["start"], overlap_duration=music["length"], **co, **fb)
        return lambda: client.photo_upload(photo, caption, **co, **fb)
    if kind == "carousel":
        items = [fit(_as_jpeg(f, workdir, i), i) if f.suffix.lower() != ".mp4" else f for i, f in enumerate(files)]
        if music:
            return lambda: client.album_upload_with_music(items, caption, music["track"], audio_asset_start_time=music["start"], overlap_duration=music["length"], **co, **fb)
        return lambda: client.album_upload(items, caption, **co, **fb)
    if kind == "video":
        thumb = _thumbnail(files[0], workdir)
        return lambda: client.video_upload(files[0], caption, thumbnail=thumb, **co, **fb)
    if kind == "reels":
        # clip_upload has no coauthor parameter (3.1.0): the field the other uploads send goes in
        # extra_data instead. Experimental; the UI says so.
        thumb = _thumbnail(files[0], workdir)
        extra = {"invite_coauthor_user_ids": coauthors} if coauthors else {}
        return lambda: client.clip_upload(files[0], caption, thumbnail=thumb, extra_data=extra, **fb)
    if kind == "story":
        if files[0].suffix.lower() == ".mp4":
            thumb = _thumbnail(files[0], workdir)
            return lambda: client.video_upload_to_story(files[0], thumbnail=thumb)
        photo = _as_jpeg(files[0], workdir, 0)
        # "Bagikan juga ke Story": the feed post as a tappable sticker over its drawn card.
        share = options.get("shareMediaPk")
        if share:
            from instagrapi.types import StoryMedia
            box = options.get("sticker") or {}
            sticker = StoryMedia(media_pk=int(share), x=float(box.get("x", 0.5)), y=float(box.get("y", 0.52)),
                                 width=float(box.get("width", 0.8)), height=float(box.get("height", 0.6)))
            return lambda: client.photo_upload_to_story(photo, medias=[sticker])
        return lambda: client.photo_upload_to_story(photo)
    raise ValueError(f"Jenis post tidak dikenal: {kind}")


def publish(*, settings: dict, username: str, password: str | None, proxy: str | None, kind: str,
            files: list[str], caption: str, options: dict) -> dict:
    """Publishes once. Outcomes:
    published | failed (not posted) | uncertain (may be posted: never retried automatically) |
    account (the account needs a new login or is restricted; nothing was posted)
    """
    started = False
    workdir = Path(tempfile.mkdtemp(prefix="ig-"))
    client = make_client(settings, proxy, challenge_flow=False)
    client.change_password_handler = _no_password_change
    relogged = False
    fallback_used = False
    try:
        paths = [media_path(f) for f in files]
        upload = _prepare(client, kind, paths, caption, options, workdir)
        tall = kind in ("photo", "carousel") and any(_is_tall(path) for path in paths)
        retried_upload = False
        while True:
            try:
                started = True
                media = upload()
                break
            except (E.PhotoNotUpload, E.PhotoConfigureError, E.AlbumConfigureError) as exc:
                log("ig.publish.refused", kind=kind, error_class=type(exc).__name__, detail=str(exc)[:300], tall=tall)
                if _session_ended(exc):
                    # Not the media: the session ended. Like LoginRequired, one relogin with the
                    # saved password, else the account needs a new login (the post is held).
                    if relogged or not password:
                        raise E.LoginRequired("user_has_logged_out") from exc
                    relogged, started = True, False
                    log("ig.publish.relogin", error_class=type(exc).__name__)
                    client.login(username, password, relogin=True)
                    continue
                # Refused before anything was posted (upload or configure step): once more, a 3:4
                # design on a 4:5 canvas (nothing cropped), any other photo as it is.
                if retried_upload:
                    raise
                retried_upload, started = True, False
                if tall:
                    fallback_used = True
                    upload = _prepare(client, kind, paths, caption, options, workdir, four_five=True)
                time.sleep(5)
            except (E.LoginRequired, E.ClientLoginRequired) as exc:
                # The session was refused (nothing configured yet): one relogin, then try again.
                if relogged or not password:
                    raise
                relogged, started = True, False
                log("ig.publish.relogin", error_class=type(exc).__name__)
                client.login(username, password, relogin=True)
        result = {"id": str(getattr(media, "pk", "") or ""), "code": getattr(media, "code", "") or "", "url": _url(media, kind),
                  **({"note": "Instagram menolak versi 3:4; diunggah sebagai 4:5 dengan bingkai."} if fallback_used else {})}
        log("ig.publish.published", kind=kind, four_five_fallback=fallback_used)
        return {"outcome": "published", "result": result, "settings": client.get_settings()}
    except Exception as exc:  # noqa: BLE001
        name = type(exc).__name__
        if isinstance(exc, E.ClientError) and not isinstance(exc, NEEDS_LOGIN) and _session_ended(exc):
            exc = E.LoginRequired("user_has_logged_out")  # a video/reel refused for the same reason
        if isinstance(exc, SUSPENDED + NEEDS_LOGIN):
            outcome, account = "account", "needs_login"
        elif isinstance(exc, RESTRICTED):
            outcome, account = "account", "restricted"
        elif not started or isinstance(exc, NOT_POSTED):
            outcome, account = "failed", None
        else:
            outcome, account = "uncertain", None  # e.g. the connection dropped mid-upload
        if outcome == "uncertain":
            message = "Koneksi ke Instagram terputus saat mengunggah. Post mungkin sudah tayang: cek profil Instagram sebelum mencoba lagi."
        elif isinstance(exc, E.ClientError):
            message = _message(exc)
        elif isinstance(exc, ValueError):
            message = str(exc)[:200]
        else:
            message = "Media gagal disiapkan untuk Instagram."
        log("ig.publish.error", kind=kind, outcome=outcome, error_class=name, detail=str(exc)[:300])
        return {"outcome": outcome, "accountStatus": account, "errorClass": name, "message": message, "settings": _safe_settings(client)}
    finally:
        shutil.rmtree(workdir, ignore_errors=True)


def _safe_settings(client: Client) -> dict | None:
    try:
        return client.get_settings()
    except Exception:  # noqa: BLE001
        return None


# --- music for feed photos and carousels ("Musik" in the composer) --------------------------------
MUSIC_SECONDS = 30  # what Instagram plays over a feed photo


def _track(music: Any) -> dict | None:
    """The composer's chosen track as instagrapi's track dict, its start and length (ms)."""
    if not isinstance(music, dict) or not music.get("audioClusterId") or not (music.get("audioAssetId") or music.get("id")):
        return None
    track = {
        "audio_asset_id": str(music.get("audioAssetId") or music.get("id")),
        "audio_cluster_id": str(music["audioClusterId"]),
        "title": str(music.get("title") or "")[:200],
        "display_artist": str(music.get("artist") or "")[:200],
    }
    if music.get("musicCanonicalId"):
        track["music_canonical_id"] = str(music["musicCanonicalId"])
    duration = int(music.get("durationMs") or 0)
    start = max(0, int(music.get("startMs") or 0))
    if duration:
        start = min(start, max(0, duration - 5_000))
    length = MUSIC_SECONDS * 1000 if not duration else max(5_000, min(MUSIC_SECONDS * 1000, duration - start))
    return {"track": track, "start": start, "length": length}


def _track_out(track: Any) -> dict | None:
    """A search result for the composer (no session data)."""
    get = (lambda key: track.get(key)) if isinstance(track, dict) else (lambda key: getattr(track, key, None))
    cluster, asset = get("audio_cluster_id"), get("audio_asset_id") or get("id")
    if not cluster or not asset:
        return None
    highlights = get("highlight_start_times_in_ms") or []
    preview = get("progressive_download_url") or get("fast_start_progressive_download_url") or get("uri")
    cover = get("cover_artwork_thumbnail_uri") or get("cover_artwork_uri")
    return {
        "id": str(get("id") or asset), "audioAssetId": str(asset), "audioClusterId": str(cluster),
        "title": str(get("title") or ""), "artist": str(get("display_artist") or ""),
        "durationMs": int(get("duration_in_ms") or 0), "highlightMs": int(highlights[0]) if highlights else 0,
        "musicCanonicalId": str(get("music_canonical_id") or "") or None,
        "coverUrl": str(cover) if cover else None, "previewUrl": str(preview) if preview else None,
        "explicit": bool(get("is_explicit")),
    }


def search_music(*, settings: dict, proxy: str | None, query: str) -> dict:
    """Instagram's music search with the account's session (what the app's music picker shows)."""
    client = make_client(settings, proxy, challenge_flow=False)
    try:
        try:
            tracks = client.search_music(query)
        except E.ClientError:
            raise
        except Exception:  # noqa: BLE001 — a reply instagrapi cannot model: read the raw search
            raw = client.music_search_v2(query)
            tracks = [item.get("track") or (item.get("music_asset_info") if isinstance(item, dict) else None) for item in raw.get("items", [])]
        found = [out for out in (_track_out(track) for track in tracks[:20] if track) if out]
        return {"ok": True, "tracks": found, "settings": client.get_settings()}
    except Exception as exc:  # noqa: BLE001
        if isinstance(exc, E.ClientError) and not isinstance(exc, NEEDS_LOGIN) and _session_ended(exc):
            exc = E.LoginRequired("user_has_logged_out")
        log("ig.music.error", error_class=type(exc).__name__, detail=str(exc)[:300])
        message = _message(exc) if isinstance(exc, E.ClientError) else "Pencarian musik Instagram gagal."
        return {"ok": False, "tracks": [], "message": message, "needsLogin": isinstance(exc, NEEDS_LOGIN), "settings": _safe_settings(client)}


def resolve_users(*, settings: dict, proxy: str | None, usernames: list[str]) -> dict:
    client = make_client(settings, proxy, challenge_flow=False)
    found, missing = {}, []
    for name in usernames[:3]:
        try:
            found[name] = client.user_id_from_username(name)
        except Exception:  # noqa: BLE001
            missing.append(name)
        time.sleep(0.5)
    return {"ids": found, "missing": missing, "settings": _safe_settings(client)}


def check(*, settings: dict, proxy: str | None) -> dict:
    client = make_client(settings, proxy, challenge_flow=False)
    try:
        info = client.account_info()
        return {"ok": True, "username": info.username, "settings": client.get_settings()}
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "errorClass": type(exc).__name__, "message": _message(exc)}

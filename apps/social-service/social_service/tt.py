"""TikTok through autotok (checked against autotok 2.1.0 source).

- Login needs a visible browser; the server has none, so it runs in a self-hosted Steel browser
  and the person logs in through Steel's live view (on_live_url). Only the *login* uses Steel: the
  upload signer starts a local headless Chromium, and Steel holds one session at a time.
  autotok picks the provider from AUTOTOK_BROWSER for every browser it opens, so instead of that
  variable the login module's open_browser is bound to the "steel" provider here.
- open_login_session() returns the cookies without saving anything: the account (cookies, user
  agent, proxy) goes back to the caller, which stores it encrypted.
- Upload: Client(Account.from_dict(...)).upload(); autotok marks UploadError, SigningError and
  RemoteBrowserError retryable; PublishUncertainError means it may be online.
"""
from __future__ import annotations

import functools
import os
import threading
from typing import Any

from . import logins, steel
from .log import log
from .security import media_path

LOGIN_TIMEOUT_SECONDS = 10 * 60


def _autotok():
    import autotok
    import autotok.auth as auth
    import autotok.errors as errors
    from autotok.browsers import open_browser
    return autotok, auth, errors, open_browser


def _bind_login_browser() -> None:
    """Login windows open in Steel; nothing else does (see module docstring)."""
    _, auth, _, open_browser = _autotok()
    provider = os.environ.get("SOCIAL_TIKTOK_LOGIN_BROWSER", "steel")
    if getattr(auth.open_browser, "_mokusocial", None) != provider:
        bound = functools.partial(open_browser, provider=provider)
        bound._mokusocial = provider  # type: ignore[attr-defined]
        auth.open_browser = bound


def make_account(data: dict):
    autotok, *_ = _autotok()
    return autotok.Account.from_dict(data)


def make_client(account, proxy: str | None):
    autotok, *_ = _autotok()
    return autotok.Client(account, proxy=proxy or False, timeout=120.0)


# --- login --------------------------------------------------------------------------------------
def _run_login(login: logins.Login, name: str, proxy: str | None) -> None:
    autotok, auth, errors, _ = _autotok()
    acquired = False
    try:
        _bind_login_browser()
        acquired = True
        if not steel.acquire():
            raise RuntimeError("Steel did not start")

        def on_live_url(url: str) -> None:
            # Steel's own link is local-only; the person opens it through the viewer gateway.
            from .viewer import make_token
            login.update(state="needs_code", kind="live_view", view_url=f"/social-view/{make_token(login.id)}/", message="")
            log("tt.login.live_view", login=login.id)

        cookies, user_agent = auth.open_login_session(proxy=proxy or None, timeout=LOGIN_TIMEOUT_SECONDS,
                                                      should_stop=lambda: logins.get(login.id) is None or login.abandoned(), on_live_url=on_live_url)
        account = autotok.Account(name=name, cookies=cookies, user_agent=user_agent, proxy=proxy or None)
        login.update(state="connected", kind="", view_url="", result={"account": account.to_dict(), "username": name})
        log("tt.login.connected", login=login.id)
    except Exception as exc:  # noqa: BLE001
        if login.abandoned() or logins.get(login.id) is None:
            login.update(state="failed", view_url="", message="Login dibatalkan.")
            log("tt.login.cancelled", login=login.id)
            return
        timed_out = "timed out" in str(exc).lower()
        message = ("Waktu login habis (10 menit). Mulai lagi." if timed_out else
                   "Jendela login ditutup sebelum selesai." if isinstance(exc, errors.LoginError) else
                   "Browser login tidak bisa dibuka. Coba lagi, atau tempel session.")
        login.update(state="timeout" if timed_out else "failed", view_url="", message=message)
        log("tt.login.failed", login=login.id, error_class=type(exc).__name__)
    finally:
        if acquired:
            steel.release()


def start_login(username: str, proxy: str | None) -> logins.Login:
    # Steel runs one browser session: a second login would close the first one's window.
    if logins.busy_window():
        login = logins.create("tiktok")
        login.update(state="failed", message=logins.BUSY_MESSAGE)
        return login
    login = logins.create("tiktok")
    login.context["window"] = True
    threading.Thread(target=_run_login, args=(login, _account_name(username), proxy), daemon=True).start()
    return login


def _account_name(username: str) -> str:
    """autotok account names: [A-Za-z0-9_.-]{1,128}; TikTok usernames fit."""
    cleaned = "".join(ch for ch in username.strip().lstrip("@") if ch.isalnum() or ch in "._-")[:64]
    return cleaned or "tiktok"


def import_session(*, username: str, session_id: str, datacenter: str | None, proxy: str | None) -> dict:
    """An account from a copied sessionid (+ tt-target-idc), checked against TikTok once."""
    autotok, _, errors, _ = _autotok()
    account = autotok.Account.from_session_id(_account_name(username), session_id.strip(), datacenter=(datacenter or "").strip() or None, proxy=proxy or None)
    try:
        ok = make_client(account, proxy).check_session()
    except errors.AutotokError as exc:
        log("tt.import.failed", error_class=type(exc).__name__)
        return {"state": "failed", "message": "Session TikTok tidak bisa diperiksa. Periksa sessionid dan proxy."}
    if not ok:
        return {"state": "failed", "message": "Session TikTok tidak berlaku. Ambil sessionid yang baru dari browser."}
    return {"state": "connected", "result": {"account": account.to_dict(), "username": _account_name(username)}}


# --- publishing ---------------------------------------------------------------------------------
def publish(*, account: dict, username: str, proxy: str | None, file: str, caption: str, options: dict) -> dict:
    """Outcomes: published | failed (retryable or not) | uncertain | account (needs a new login)."""
    _, _, errors, _ = _autotok()
    started = False
    try:
        path = media_path(file)
        client = make_client(make_account(account), proxy)
        visibility = "private" if options.get("visibility") == "private" else "public"
        started = True
        result = client.upload(str(path), caption, visibility=visibility,
                               allow_comment=bool(options.get("allowComment", True)), allow_duet=bool(options.get("allowDuet", False)),
                               allow_stitch=bool(options.get("allowStitch", False)), ai_label=bool(options.get("aiLabel", False)))
        video_id = str(getattr(result, "video_id", "") or "")
        handle = (username or "").lstrip("@")
        url = f"https://www.tiktok.com/@{handle}/video/{video_id}" if handle and video_id else ""
        log("tt.publish.published")
        return {"outcome": "published", "result": {"id": video_id, "url": url}}
    except Exception as exc:  # noqa: BLE001
        name = type(exc).__name__
        retryable = bool(getattr(exc, "retryable", False))
        if isinstance(exc, errors.NotLoggedInError):
            outcome, account_status, message = "account", "needs_login", "Session TikTok berakhir. Hubungkan ulang akun ini."
        elif isinstance(exc, errors.PublishUncertainError):
            outcome, account_status, message = "uncertain", None, "TikTok tidak memberi jawaban pasti. Post mungkin sudah tayang: cek profil TikTok sebelum mencoba lagi."
        elif isinstance(exc, errors.ValidationError):
            outcome, account_status, message = "failed", None, "TikTok menolak video atau opsinya. Periksa durasi, format, dan caption."
        elif isinstance(exc, errors.PublishError):
            # TikTok's own reason (status_code / status_msg) is not secret and tells what to fix.
            reason = str(getattr(exc, "status_msg", "") or "").strip()[:200]
            status = getattr(exc, "status_code", None)
            outcome, account_status = "failed", None
            message = f"TikTok menolak post ini: {reason or 'tanpa alasan'}" + (f" (kode {status})." if status is not None else ".")
        elif isinstance(exc, errors.AutotokError):
            outcome, account_status, message = "failed", None, ("Unggah ke TikTok terputus; dicoba lagi otomatis." if retryable else "TikTok tidak bisa dipakai saat ini.")
        elif not started:
            outcome, account_status, message = "failed", None, (str(exc)[:200] if isinstance(exc, ValueError) else "Media gagal disiapkan untuk TikTok.")
        else:
            outcome, account_status, message = "uncertain", None, "Koneksi ke TikTok terputus. Post mungkin sudah tayang: cek profil sebelum mencoba lagi."
        log("tt.publish.error", outcome=outcome, error_class=name, retryable=retryable,
            tiktok_status=getattr(exc, "status_code", None), tiktok_message=str(getattr(exc, "status_msg", "") or "")[:200] or None)
        return {"outcome": outcome, "accountStatus": account_status, "errorClass": name, "message": message, "retryable": retryable and outcome == "failed"}


def check(*, account: dict, proxy: str | None) -> dict:
    try:
        ok = make_client(make_account(account), proxy).check_session()
        return {"ok": bool(ok), **({} if ok else {"message": "Session TikTok tidak berlaku."})}
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "errorClass": type(exc).__name__, "message": "Session TikTok tidak bisa diperiksa."}

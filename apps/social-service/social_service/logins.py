"""Logins in progress, kept in memory for a few minutes.

A login runs in its own thread so it can wait (an Instagram challenge needs a code the person reads
from email/SMS; a TikTok login waits for the person in the browser). The HTTP request that started
it returns as soon as the login finishes or needs something; later requests poll it or hand it the
code. Nothing here is persisted: a restart of the service cancels logins in progress.
"""
import secrets
import threading
import time
from dataclasses import dataclass, field
from typing import Any, Callable

TTL_SECONDS = 15 * 60
# A login nobody polls any more (dialog or tab closed, connection lost) is given up.
ABANDON_SECONDS = 90


@dataclass
class Login:
    id: str
    platform: str
    # waiting (thread busy) | needs_code | connected | failed | timeout
    state: str = "waiting"
    kind: str = ""          # two_factor | challenge (Instagram); live_view (TikTok)
    via: str = ""           # sms | email | totp
    view_url: str = ""      # TikTok live view
    message: str = ""
    result: dict = field(default_factory=dict)   # connected: session + profile (secret, never logged)
    context: dict = field(default_factory=dict)  # private resume data (username, password, settings)
    created: float = field(default_factory=time.monotonic)
    # Last time someone asked about this login (the web app polls while its dialog is open).
    seen: float = field(default_factory=time.monotonic)
    changed: threading.Condition = field(default_factory=threading.Condition)
    code: str = ""
    code_event: threading.Event = field(default_factory=threading.Event)

    def update(self, **values: Any) -> None:
        with self.changed:
            for key, value in values.items():
                setattr(self, key, value)
            self.changed.notify_all()

    def wait_change(self, timeout: float, settled: Callable[["Login"], bool]) -> None:
        """Waits until `settled(self)` or the timeout."""
        deadline = time.monotonic() + timeout
        with self.changed:
            while not settled(self):
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    return
                self.changed.wait(remaining)

    def touch(self) -> None:
        self.seen = time.monotonic()

    def abandoned(self) -> bool:
        return time.monotonic() - self.seen > ABANDON_SECONDS

    def public(self) -> dict:
        """What the web app may see (no secrets except the session on `connected`, sent once)."""
        data = {"loginId": self.id, "platform": self.platform, "state": self.state}
        if self.kind:
            data["kind"] = self.kind
        if self.via:
            data["via"] = self.via
        if self.view_url:
            data["viewUrl"] = self.view_url
        if self.message:
            data["message"] = self.message
        if self.state == "connected":
            data["result"] = self.result
        return data


_logins: dict[str, Login] = {}
_lock = threading.Lock()


def create(platform: str) -> Login:
    sweep()
    login = Login(id="lg_" + secrets.token_urlsafe(18), platform=platform)
    with _lock:
        _logins[login.id] = login
    return login


def get(login_id: str) -> Login | None:
    sweep()
    with _lock:
        return _logins.get(login_id)


def busy_window() -> bool:
    """A login window (TikTok or Instagram) is still running and watched: Steel has one session."""
    sweep()
    with _lock:
        return any(item.context.get("window") and item.state in ("waiting", "needs_code") and not item.abandoned()
                   for item in _logins.values())


BUSY_MESSAGE = "Jendela login sedang dipakai login lain. Coba lagi dalam beberapa menit."


def discard(login_id: str) -> None:
    with _lock:
        login = _logins.pop(login_id, None)
    if login:
        login.code_event.set()  # a thread blocked on a code gives up


def sweep() -> None:
    now = time.monotonic()
    with _lock:
        expired = [key for key, login in _logins.items() if now - login.created > TTL_SECONDS]
        for key in expired:
            login = _logins.pop(key)
            login.code_event.set()

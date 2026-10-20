"""The self-hosted Steel browser for TikTok logins, started only while someone logs in.

Steel plus its Chromium take about 1 GB; the server has 3.6 GB, so the systemd unit
(mokusocial-steel) is started for a login and stopped when no login needs it (STEEL_ON_DEMAND=1).
"""
from __future__ import annotations

import os
import subprocess
import threading
import time
import urllib.request

from .log import log

_lock = threading.Lock()
_users = 0


def base_url() -> str:
    return os.environ.get("STEEL_BASE_URL", "http://127.0.0.1:3022").rstrip("/")


def _answers(url: str) -> bool:
    try:
        with urllib.request.urlopen(url, timeout=3) as response:
            return response.status < 500
    except Exception:  # noqa: BLE001 — not up yet
        return False


def _ready(timeout: float) -> bool:
    """The API and its Chromium answer, and Steel has finished preparing the first page.

    Steel's API answers before its own browser launch has finished attaching to the first
    page; a session requested in that window breaks the launch (the login fails at once).
    """
    cdp = os.environ.get("STEEL_CDP_URL", "http://127.0.0.1:9222").rstrip("/") + "/json/version"
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if _answers(base_url() + "/v1/sessions/debug") and _answers(cdp):
            time.sleep(float(os.environ.get("STEEL_SETTLE_SECONDS", "4")))
            return True
        time.sleep(1)
    return False


def _systemctl(action: str) -> None:
    unit = os.environ.get("STEEL_UNIT", "mokusocial-steel")
    subprocess.run(["systemctl", "--user", action, unit], check=False, timeout=60, capture_output=True)


def acquire() -> bool:
    """Steel is up for one more login (True when it answers)."""
    global _users
    with _lock:
        _users += 1
        if os.environ.get("STEEL_ON_DEMAND", "1") == "1":
            _systemctl("start")
    up = _ready(60)
    log("steel.acquire", ready=up)
    return up


def release() -> None:
    global _users
    with _lock:
        _users = max(0, _users - 1)
        if _users == 0 and os.environ.get("STEEL_ON_DEMAND", "1") == "1":
            _systemctl("stop")
            _systemctl("reset-failed")
            log("steel.stopped")


def open_session(timeout_seconds: float) -> tuple[str, str]:
    """A Steel browser session (id, CDP websocket URL) for a login window."""
    import json
    body = json.dumps({"timeout": int(max(60, timeout_seconds) * 1000)}).encode()
    request = urllib.request.Request(base_url() + "/v1/sessions", data=body, method="POST",
                                     headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=30) as response:
        session_id = json.load(response)["id"]
    connect = (os.environ.get("STEEL_CONNECT_URL") or base_url().replace("http", "ws", 1) + "/").strip()
    return session_id, connect + ("&" if "?" in connect else "?") + f"sessionId={session_id}"


def close_session(session_id: str) -> None:
    try:
        request = urllib.request.Request(base_url() + f"/v1/sessions/{session_id}/release", data=b"{}", method="POST",
                                         headers={"Content-Type": "application/json"})
        urllib.request.urlopen(request, timeout=15).close()
    except Exception:  # noqa: BLE001 — Steel stops anyway when no login needs it
        pass

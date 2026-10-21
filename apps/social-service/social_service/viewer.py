"""The TikTok login window, reachable from the person's browser.

Steel's live view (/v1/sessions/debug + the /v1/sessions/cast websocket) has no authentication,
and Steel's root path is a full CDP endpoint. Only these two are exposed, under
/social-view/<token>/, and only while that login waits for the person. The token is
<loginId>.<expiry>.<HMAC(SOCIAL_SERVICE_TOKEN)>. The reverse proxy forwards /social-view/* only.
"""
from __future__ import annotations

import asyncio
import hashlib
import hmac
import os
import time
import urllib.request

from fastapi import APIRouter, HTTPException, Request, WebSocket
from fastapi.responses import HTMLResponse

from .log import log
from . import logins, steel

router = APIRouter()
STEEL_DOMAIN = os.environ.get("STEEL_DOMAIN", "steel.invalid")
VIEW_TTL = 15 * 60


def _sign(payload: str) -> str:
    key = os.environ.get("SOCIAL_SERVICE_TOKEN", "").encode()
    return hmac.new(key, payload.encode(), hashlib.sha256).hexdigest()[:40]


def make_token(login_id: str) -> str:
    payload = f"{login_id}.{int(time.time()) + VIEW_TTL}"
    return f"{payload}.{_sign(payload)}"


def _login_for(token: str) -> logins.Login:
    try:
        login_id, expiry, signature = token.rsplit(".", 2)
    except ValueError:
        raise HTTPException(status_code=404)
    if not os.environ.get("SOCIAL_SERVICE_TOKEN") or not hmac.compare_digest(signature, _sign(f"{login_id}.{expiry}")) or int(expiry) < time.time():
        raise HTTPException(status_code=404)
    login = logins.get(login_id)
    if not login or login.platform not in ("tiktok", "instagram") or login.kind != "live_view" or login.state != "needs_code":
        raise HTTPException(status_code=404)
    return login


SECURITY_HEADERS = {
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    # Shown inside the Akun publikasi dialog (same site) or its own tab; never framed elsewhere.
    "Content-Security-Policy": "frame-ancestors 'self'",
}


# Steel's player never reconnects: a dropped cast connection (navigation inside TikTok, a new
# tab, a network blip) leaves a frozen frame that ignores clicks. Reconnect while the tab exists.
_CLOSE_ANCHOR = "ws.onclose = () => {"
_RECONNECT = """ws.onclose = () => {
                  const mkIntentional = Boolean(tabs[pageId] && tabs[pageId].intentionalClose);
                  const mkKey = 'mkRetry:' + pageId;
                  window[mkKey] = (window[mkKey] || 0) + 1;
                  if (!mkIntentional && window[mkKey] <= 20 && (pageId === 'tab-discovery' || tabs[pageId])) {
                      setTimeout(() => {
                          const current = tabs[pageId] && tabs[pageId].websocket;
                          if (pageId === 'tab-discovery' || !current || current.readyState === WebSocket.CLOSED) {
                              if (tabs[pageId]) tabs[pageId].reconnecting = false;
                              const next = connectTabWebSocket(pageId);
                              if (pageId === 'tab-discovery' && next) tabDiscoveryWebSocket = next;
                          }
                      }, Math.min(500 * window[mkKey], 4000));
                  }
"""
_OPEN_ANCHOR = "ws.onopen = () => {"
_OPEN = """ws.onopen = () => {
                  window['mkRetry:' + pageId] = 0;
"""


def _with_reconnect(html: str) -> str:
    if html.count(_CLOSE_ANCHOR) != 1 or html.count(_OPEN_ANCHOR) != 1:
        log("viewer.reconnect.unpatched")
        return html
    return html.replace(_CLOSE_ANCHOR, _RECONNECT, 1).replace(_OPEN_ANCHOR, _OPEN, 1)


@router.get("/social-view/{token}/")
def view_page(token: str, request: Request) -> HTMLResponse:
    _login_for(token)
    url = steel.base_url() + "/v1/sessions/debug?interactive=true&showControls=true"
    with urllib.request.urlopen(url, timeout=10) as response:
        html = response.read().decode("utf-8", "replace")
    host = request.headers.get("x-forwarded-host") or request.headers.get("host", "")
    scheme = "wss" if (request.headers.get("x-forwarded-proto") or request.url.scheme) in ("https", "wss") else "ws"
    for proto in ("ws", "wss"):
        html = html.replace(f"{proto}://{STEEL_DOMAIN}/v1/sessions/cast", f"{scheme}://{host}/social-view/{token}/cast")
    html = html.replace("<title>", "<title>Login TikTok · Mokusocial — ", 1) if "<title>" in html else html
    html = _with_reconnect(html)
    return HTMLResponse(html, headers=SECURITY_HEADERS)


@router.websocket("/social-view/{token}/cast")
async def view_cast(websocket: WebSocket, token: str) -> None:
    try:
        _login_for(token)
    except HTTPException:
        await websocket.close(code=4404)
        return
    import websockets

    query = websocket.url.query
    upstream_url = steel.base_url().replace("http", "ws", 1) + "/v1/sessions/cast" + (f"?{query}" if query else "")
    await websocket.accept()
    try:
        async with websockets.connect(upstream_url, max_size=None, open_timeout=10) as upstream:
            async def client_to_steel():
                while True:
                    message = await websocket.receive()
                    if message.get("type") == "websocket.disconnect":
                        break
                    if message.get("text") is not None:
                        await upstream.send(message["text"])
                    elif message.get("bytes") is not None:
                        await upstream.send(message["bytes"])

            async def steel_to_client():
                async for message in upstream:
                    if isinstance(message, bytes):
                        await websocket.send_bytes(message)
                    else:
                        await websocket.send_text(message)

            tasks = [asyncio.create_task(client_to_steel()), asyncio.create_task(steel_to_client())]
            done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            for task in tasks:
                task.cancel()
            ended = done.pop()
            failure = ended.exception() if not ended.cancelled() else None
            log("viewer.cast.closed", side="browser" if ended is tasks[0] else "steel",
                ws_close=upstream.close_code, error_class=type(failure).__name__ if failure else None)
    except Exception as exc:  # noqa: BLE001 — the window closes; the login thread reports the outcome
        log("viewer.cast.failed", error_class=type(exc).__name__)
    finally:
        try:
            await websocket.close()
        except Exception:  # noqa: BLE001
            pass

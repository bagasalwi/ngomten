"""Internal HTTP API (FastAPI). Bound to 127.0.0.1; every route needs X-Internal-Token."""
from __future__ import annotations

from typing import Literal, Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel, Field

from . import ig, logins, tt
from .viewer import router as viewer_router
from .log import get_logger, log

get_logger()
app = FastAPI(title="mokusocial-social", docs_url=None, redoc_url=None, openapi_url=None)
# The TikTok login window (the only routes the reverse proxy forwards: /social-view/*).
app.include_router(viewer_router)

LOGIN_WAIT_SECONDS = 25.0


@app.exception_handler(RequestValidationError)
async def log_refused_request(request: Request, exc: RequestValidationError):
    """A refused request is logged (route and field names only, never values)."""
    fields = sorted({".".join(str(part) for part in error.get("loc", ())[1:]) for error in exc.errors()})
    log("request.invalid", path=request.url.path, fields=fields)
    return await request_validation_exception_handler(request, exc)


def require_token(x_internal_token: Optional[str] = Header(default=None)) -> None:
    from .security import token_ok
    if not token_ok(x_internal_token):
        raise HTTPException(status_code=401, detail="unauthorized")


def _settled(login: logins.Login) -> bool:
    return login.state != "waiting"


@app.get("/health")
def health() -> dict:
    return {"ok": True}


# --- Instagram ----------------------------------------------------------------------------------
class IgLoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=256)
    proxy: Optional[str] = Field(default=None, max_length=500)
    settings: Optional[dict] = None


class CodeIn(BaseModel):
    code: str = Field(min_length=4, max_length=12)


@app.post("/ig/login", dependencies=[Depends(require_token)])
def ig_login(body: IgLoginIn) -> dict:
    login = ig.start_login(body.username.strip().lstrip("@"), body.password, body.proxy, body.settings)
    login.wait_change(LOGIN_WAIT_SECONDS, _settled)
    return login.public()


@app.get("/ig/login/{login_id}", dependencies=[Depends(require_token)])
def ig_login_status(login_id: str) -> dict:
    login = logins.get(login_id)
    if not login or login.platform != "instagram":
        raise HTTPException(status_code=404, detail="login not found")
    login.touch()
    if login.context.get("window"):
        # Long poll, like TikTok: the window link, then connected / failed.
        before = (login.state, login.view_url, login.message)
        login.wait_change(15.0, lambda item: (item.state, item.view_url, item.message) != before)
        login.touch()
    else:
        login.wait_change(5.0, _settled)
    return login.public()


class IgWindowIn(BaseModel):
    proxy: Optional[str] = Field(default=None, max_length=500)
    settings: Optional[dict] = None


@app.post("/ig/window", dependencies=[Depends(require_token)])
def ig_window(body: IgWindowIn) -> dict:
    """Login on instagram.com in the Steel window; the answer carries the window link when ready."""
    login = ig.start_window_login(body.proxy, body.settings)
    login.wait_change(30.0, lambda item: item.state != "waiting" or bool(item.view_url))
    return login.public()


class IgImportIn(BaseModel):
    sessionId: str = Field(min_length=30, max_length=300)
    proxy: Optional[str] = Field(default=None, max_length=500)
    settings: Optional[dict] = None


@app.post("/ig/import", dependencies=[Depends(require_token)])
def ig_import(body: IgImportIn) -> dict:
    return ig.import_session(body.sessionId, body.proxy, body.settings)


@app.post("/ig/login/{login_id}/code", dependencies=[Depends(require_token)])
def ig_login_code(login_id: str, body: CodeIn) -> dict:
    login = logins.get(login_id)
    if not login or login.platform != "instagram" or login.state != "needs_code":
        raise HTTPException(status_code=404, detail="login not waiting for a code")
    ig.submit_code(login, body.code)
    login.wait_change(LOGIN_WAIT_SECONDS, _settled)
    return login.public()


@app.delete("/logins/{login_id}", dependencies=[Depends(require_token)])
def cancel_login(login_id: str) -> dict:
    logins.discard(login_id)
    return {"ok": True}


class IgPublishIn(BaseModel):
    settings: dict
    username: str
    password: Optional[str] = None
    proxy: Optional[str] = None
    kind: Literal["photo", "carousel", "video", "reels", "story"]
    files: list[str] = Field(min_length=1, max_length=20)
    caption: str = Field(default="", max_length=2200)
    options: dict = Field(default_factory=dict)


@app.post("/ig/publish", dependencies=[Depends(require_token)])
def ig_publish(body: IgPublishIn) -> dict:
    log("ig.publish.start", kind=body.kind, files=len(body.files))
    return ig.publish(settings=body.settings, username=body.username, password=body.password, proxy=body.proxy,
                      kind=body.kind, files=body.files, caption=body.caption, options=body.options)


class IgResolveIn(BaseModel):
    settings: dict
    proxy: Optional[str] = None
    usernames: list[str] = Field(min_length=1, max_length=3)


@app.post("/ig/resolve-users", dependencies=[Depends(require_token)])
def ig_resolve(body: IgResolveIn) -> dict:
    return ig.resolve_users(settings=body.settings, proxy=body.proxy, usernames=[u.strip().lstrip("@") for u in body.usernames])


class IgMusicIn(BaseModel):
    settings: dict
    proxy: Optional[str] = None
    query: str = Field(min_length=1, max_length=100)


@app.post("/ig/music/search", dependencies=[Depends(require_token)])
def ig_music(body: IgMusicIn) -> dict:
    return ig.search_music(settings=body.settings, proxy=body.proxy, query=body.query.strip())


# --- TikTok ---------------------------------------------------------------------------------------
class TtLoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    proxy: Optional[str] = Field(default=None, max_length=500)


@app.post("/tt/login", dependencies=[Depends(require_token)])
def tt_login(body: TtLoginIn) -> dict:
    login = tt.start_login(body.username, body.proxy)
    # The browser takes a few seconds; the web app polls until the window link is ready.
    login.wait_change(20.0, _settled)
    return login.public()


@app.get("/tt/login/{login_id}", dependencies=[Depends(require_token)])
def tt_login_status(login_id: str) -> dict:
    login = logins.get(login_id)
    if not login or login.platform != "tiktok":
        raise HTTPException(status_code=404, detail="login not found")
    login.touch()
    # Long poll: answers when the state changes (live view ready, connected) or after 15 s.
    before = (login.state, login.view_url)
    login.wait_change(15.0, lambda item: (item.state, item.view_url) != before)
    login.touch()
    return login.public()


class TtImportIn(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    sessionId: str = Field(min_length=10, max_length=200)
    targetIdc: Optional[str] = Field(default=None, max_length=64)
    proxy: Optional[str] = Field(default=None, max_length=500)


@app.post("/tt/import", dependencies=[Depends(require_token)])
def tt_import(body: TtImportIn) -> dict:
    return tt.import_session(username=body.username, session_id=body.sessionId, datacenter=body.targetIdc, proxy=body.proxy)


class TtPublishIn(BaseModel):
    account: dict
    username: str = ""
    proxy: Optional[str] = None
    file: str
    caption: str = Field(min_length=1, max_length=2200)
    options: dict = Field(default_factory=dict)


@app.post("/tt/publish", dependencies=[Depends(require_token)])
def tt_publish(body: TtPublishIn) -> dict:
    log("tt.publish.start")
    return tt.publish(account=body.account, username=body.username, proxy=body.proxy, file=body.file, caption=body.caption, options=body.options)


class CheckIn(BaseModel):
    settings: Optional[dict] = None
    account: Optional[dict] = None
    proxy: Optional[str] = None


@app.post("/ig/check", dependencies=[Depends(require_token)])
def ig_check(body: CheckIn) -> dict:
    """Is the saved Instagram session still accepted? (no post, no password)"""
    return ig.check(settings=body.settings or {}, proxy=body.proxy)


@app.post("/tt/check", dependencies=[Depends(require_token)])
def tt_check(body: CheckIn) -> dict:
    """Is the saved TikTok session still accepted? (no post)"""
    return tt.check(account=body.account or {}, proxy=body.proxy)

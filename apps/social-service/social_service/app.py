"""Internal HTTP API (FastAPI). Bound to 127.0.0.1; every route needs X-Internal-Token."""
from __future__ import annotations

from typing import Literal, Optional

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from . import ig, logins
from .log import get_logger, log

get_logger()
app = FastAPI(title="mokusocial-social", docs_url=None, redoc_url=None, openapi_url=None)

LOGIN_WAIT_SECONDS = 25.0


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
    login.wait_change(5.0, _settled)
    return login.public()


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

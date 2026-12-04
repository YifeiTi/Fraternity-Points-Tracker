"""Single backend authentication boundary. No JWT decoding or validation here."""
from typing import Annotated, Literal
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel
from backend.errors import APIError

bearer = HTTPBearer(auto_error=False)


class Principal(BaseModel):
    member_id: str
    role: Literal["member", "officer"]
    active: bool


def authenticate(credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]) -> Principal:
    if credentials is None:
        raise APIError(401, "UNAUTHORIZED", "A bearer token is required")
    # TODO(yifei): Validate Cognito JWT, map identity to a member, and load role/activity.
    # A supplied token is NEVER trusted by this scaffold, including in local mode.
    raise NotImplementedError("TODO(yifei): Cognito authentication and member lookup")


def require_member(principal: Annotated[Principal, Depends(authenticate)]) -> Principal:
    if not principal.active:
        raise APIError(403, "FORBIDDEN", "An active chapter membership is required")
    return principal


def require_officer(principal: Annotated[Principal, Depends(require_member)]) -> Principal:
    if principal.role != "officer":
        raise APIError(403, "FORBIDDEN", "An officer role is required")
    return principal

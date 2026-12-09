"""Validate Cognito access tokens and delegate chapter membership to persistence."""
from functools import lru_cache
from typing import Annotated, Callable, Literal

import jwt
import boto3
from botocore.config import Config
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient
from pydantic import BaseModel

from backend.errors import APIError
from backend.settings import Settings

bearer = HTTPBearer(auto_error=False)


class Principal(BaseModel):
    member_id: str
    role: Literal["member", "officer"]
    active: bool


# Optional explicit adapter/test override. The built-in resolver reads a member
# keyed by Cognito sub. Role and active status come from the chapter record,
# never from a browser field or an unverified token claim.
MemberResolver = Callable[[str], Principal | None]


@lru_cache(maxsize=8)
def _dynamodb_client(region: str, endpoint_url: str | None):
    # A low-level client is safe to share between request threads. Credentials
    # come from the normal SDK chain / ECS task role, never application settings.
    return boto3.session.Session().client(
        "dynamodb", region_name=region, endpoint_url=endpoint_url,
        config=Config(connect_timeout=3, read_timeout=5,
                      retries={"mode": "standard", "total_max_attempts": 3}),
    )


def resolve_member(sub: str, settings: Settings) -> Principal | None:
    """Read the current chapter record; approved contract: member_id = sub."""
    if not settings.members_table_name or not settings.aws_region:
        raise NotImplementedError("MEMBERS_TABLE_NAME and AWS_REGION are required")
    response = _dynamodb_client(settings.aws_region, settings.dynamodb_endpoint_url).get_item(
        TableName=settings.members_table_name,
        Key={"member_id": {"S": sub}},
        ConsistentRead=True,
        ProjectionExpression="member_id, #role, active",
        ExpressionAttributeNames={"#role": "role"},
    )
    item = response.get("Item")
    if item is None:
        return None
    # Missing/malformed attributes fail closed. Never default role or activity,
    # and never cache records: inactivation/demotion takes effect on next read.
    member_id = item.get("member_id", {}).get("S")
    role = item.get("role", {}).get("S")
    active = item.get("active", {}).get("BOOL")
    if (member_id != sub or role not in ("member", "officer")
            or type(active) is not bool):
        raise APIError(500, "INTERNAL_ERROR", "Invalid chapter membership configuration")
    return Principal(member_id=member_id, role=role, active=active)


@lru_cache(maxsize=8)
def _jwks_client(issuer: str) -> PyJWKClient:
    return PyJWKClient(f"{issuer}/.well-known/jwks.json", cache_jwk_set=True, lifespan=3600)


def verify_access_token(token: str, settings: Settings) -> dict:
    if not settings.aws_region or not settings.cognito_user_pool_id or not settings.cognito_app_client_id:
        raise NotImplementedError("Cognito configuration is required")
    if not settings.cognito_user_pool_id.startswith(f"{settings.aws_region}_"):
        raise NotImplementedError("Cognito pool ID does not match configured region")
    issuer = f"https://cognito-idp.{settings.aws_region}.amazonaws.com/{settings.cognito_user_pool_id}"
    try:
        key = _jwks_client(issuer).get_signing_key_from_jwt(token)
        claims = jwt.decode(
            token, key.key, algorithms=["RS256"], issuer=issuer,
            options={"verify_aud": False, "require": ["exp", "iat", "iss", "sub", "token_use", "client_id"]},
            leeway=0,
        )
    except (jwt.PyJWTError, ValueError, TypeError, OSError):
        raise APIError(401, "UNAUTHORIZED", "Invalid bearer token") from None
    if (claims.get("token_use") != "access"
            or claims.get("client_id") != settings.cognito_app_client_id
            or ("aud" in claims and claims["aud"] != settings.cognito_app_client_id)
            or not isinstance(claims.get("sub"), str) or not claims["sub"]):
        raise APIError(401, "UNAUTHORIZED", "Invalid bearer token")
    return claims


def authenticate(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    request: Request,
) -> Principal:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise APIError(401, "UNAUTHORIZED", "A bearer token is required")
    claims = verify_access_token(credentials.credentials, request.app.state.settings)
    resolver: MemberResolver | None = getattr(request.app.state, "member_resolver", None)
    if resolver is None:
        principal = resolve_member(claims["sub"], request.app.state.settings)
    else:
        principal = resolver(claims["sub"])
    if principal is None:
        raise APIError(403, "FORBIDDEN", "No chapter membership is linked to this account")
    groups = claims.get("cognito:groups", [])
    if not isinstance(groups, list) or not all(isinstance(group, str) for group in groups):
        raise APIError(401, "UNAUTHORIZED", "Invalid bearer token")
    if principal.role == "officer" and "Officer" not in groups:
        raise APIError(403, "FORBIDDEN", "An officer role is required")
    return principal


def require_member(principal: Annotated[Principal, Depends(authenticate)]) -> Principal:
    if not principal.active:
        raise APIError(403, "FORBIDDEN", "An active chapter membership is required")
    return principal


def require_officer(principal: Annotated[Principal, Depends(require_member)]) -> Principal:
    if principal.role != "officer":
        raise APIError(403, "FORBIDDEN", "An officer role is required")
    return principal

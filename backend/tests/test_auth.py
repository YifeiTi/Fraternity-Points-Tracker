from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import Depends
from fastapi.testclient import TestClient

from backend.auth import Principal, require_officer, verify_access_token
from backend.errors import APIError
from backend.main import create_app
from backend.settings import Settings


KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
SETTINGS = Settings(
    aws_region="us-east-1", cognito_user_pool_id="us-east-1_test",
    cognito_app_client_id="browser-client",
)
ISSUER = "https://cognito-idp.us-east-1.amazonaws.com/us-east-1_test"


def token(**overrides):
    now = datetime.now(timezone.utc)
    claims = {
        "iss": ISSUER, "sub": "cognito-sub", "client_id": "browser-client",
        "token_use": "access", "iat": now, "exp": now + timedelta(minutes=5),
        "cognito:groups": ["Officer"],
    }
    claims.update(overrides)
    return jwt.encode(claims, KEY, algorithm="RS256", headers={"kid": "test-key"})


@pytest.fixture(autouse=True)
def fake_jwks(monkeypatch):
    monkeypatch.setattr("backend.auth._jwks_client", lambda issuer: SimpleNamespace(
        get_signing_key_from_jwt=lambda value: SimpleNamespace(key=KEY.public_key())
    ))


def test_valid_access_token_and_database_role():
    app = create_app(SETTINGS)
    app.state.member_resolver = lambda sub: Principal(member_id="member-1", role="officer", active=True) if sub == "cognito-sub" else None

    @app.get("/_test/principal")
    def principal(value: Principal = Depends(require_officer)):
        return value

    client = TestClient(app, raise_server_exceptions=False)
    response = client.get("/_test/principal", headers={"Authorization": f"Bearer {token()}"})
    assert response.status_code == 200
    assert response.json() == {"member_id": "member-1", "role": "officer", "active": True}


@pytest.mark.parametrize("overrides", [
    {"iss": "https://wrong.example"}, {"client_id": "other-client"},
    {"token_use": "id"}, {"aud": "other-client"},
    {"exp": datetime.now(timezone.utc) - timedelta(seconds=1)},
])
def test_invalid_claims_rejected(overrides):
    with pytest.raises(APIError) as exc:
        verify_access_token(token(**overrides), SETTINGS)
    assert exc.value.status == 401


def test_bad_signature_rejected():
    other = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    forged = jwt.encode(
        {"iss": ISSUER, "sub": "cognito-sub", "client_id": "browser-client",
         "token_use": "access", "iat": datetime.now(timezone.utc),
         "exp": datetime.now(timezone.utc) + timedelta(minutes=5)},
        other, algorithm="RS256", headers={"kid": "test-key"},
    )
    with pytest.raises(APIError) as exc:
        verify_access_token(forged, SETTINGS)
    assert exc.value.status == 401


def test_missing_resolver_and_officer_group():
    app = create_app(SETTINGS)
    client = TestClient(app, raise_server_exceptions=False)
    headers = {"Authorization": f"Bearer {token()}"}
    assert client.get("/events", headers=headers).status_code == 501
    app.state.member_resolver = lambda sub: Principal(member_id="member-1", role="officer", active=True)
    headers = {"Authorization": f"Bearer {token(**{'cognito:groups': []})}"}
    assert client.get("/events", headers=headers).status_code == 403


@pytest.mark.parametrize("principal,claims,status", [
    (None, {}, 403),
    (Principal(member_id="m", role="member", active=False), {}, 403),
    (Principal(member_id="m", role="member", active=True), {}, 403),
    (Principal(member_id="m", role="officer", active=True), {"cognito:groups": []}, 403),
    (Principal(member_id="m", role="officer", active=True), {}, 501),
])
def test_attendance_routes_require_current_active_officer(principal, claims, status):
    app = create_app(SETTINGS)
    app.state.member_resolver = lambda sub: principal
    client = TestClient(app, raise_server_exceptions=False)
    headers = {"Authorization": f"Bearer {token(**claims)}"}
    assert client.get("/members", headers=headers).status_code == status
    assert client.get("/events/e1/attendance", headers=headers).status_code == status
    assert client.post("/events/e1/attendance", json={"member_ids": ["m"]}, headers=headers).status_code == status


def test_invalid_token_does_not_reach_member_lookup():
    app = create_app(SETTINGS)
    lookups = []
    app.state.member_resolver = lambda sub: lookups.append(sub)
    client = TestClient(app, raise_server_exceptions=False)
    response = client.get("/members", headers={"Authorization": f"Bearer {token(token_use='id')}"})
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"
    assert lookups == []

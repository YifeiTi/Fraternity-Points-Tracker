import pytest
from fastapi.testclient import TestClient
from backend.auth import Principal, authenticate
from backend.errors import APIError
from backend.main import create_app
from backend.settings import Settings


@pytest.fixture
def app():
    return create_app(Settings())


@pytest.fixture
def client(app):
    return TestClient(app, raise_server_exceptions=False)


def sign_in(app, role="officer", active=True):
    # Test-only injection: never shipped as an authentication bypass.
    app.dependency_overrides[authenticate] = lambda: Principal(member_id="member-test", role=role, active=active)


def test_health_without_database_or_auth(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_authentication_fails_closed(client):
    assert client.get("/events").status_code == 401
    response = client.get("/events", headers={"Authorization": "Bearer untrusted"})
    assert response.status_code == 501
    assert response.json()["error"]["code"] == "NOT_IMPLEMENTED"


def test_member_cannot_read_other_members_or_write(app, client):
    sign_in(app, "member")
    assert client.get("/members/another/points").status_code == 403
    assert client.get("/members/another/history").status_code == 403
    assert client.post("/events", json={"name": "Meeting", "starts_at": "2026-12-10T18:00:00Z"}).status_code == 403
    assert client.get("/members").status_code == 403
    assert client.get("/events/event-test/attendance").status_code == 403
    assert client.post("/events/event-test/attendance", json={"member_ids": ["member-test"]}).status_code == 403
    # Proves 'me' does not resolve as an officer-only member ID.
    assert client.get("/members/me/points").status_code == 501


def test_inactive_officer_cannot_record_attendance(app, client):
    sign_in(app, active=False)
    assert client.post("/events/event-test/attendance", json={"member_ids": ["member-test"]}).status_code == 403


ENDPOINTS = [
    ("GET", "/events", None),
    ("POST", "/events", {"name": "Meeting", "starts_at": "2026-12-10T18:00:00Z"}),
    ("GET", "/events/event-test", None),
    ("GET", "/events/event-test/attendance", None),
    ("POST", "/events/event-test/attendance", {"member_ids": ["member-test"]}),
    ("GET", "/members", None),
    ("POST", "/members/member-test/points", {"amount": 1, "reason": "Service", "event_id": "event-test"}),
    ("GET", "/members/me/points", None),
    ("GET", "/members/me/history", None),
    ("GET", "/members/member-test/points", None),
    ("GET", "/members/member-test/history", None),
    ("GET", "/leaderboard?scope=semester&term=winter&year=2026", None),
    ("POST", "/members", {"identity_reference": "existing-sub", "display_name": "Test Member"}),
    ("POST", "/members/member-test/inactivate", None),
]


@pytest.mark.parametrize("method,path,body", ENDPOINTS)
def test_every_business_endpoint_is_an_explicit_stub(app, client, method, path, body):
    sign_in(app)
    response = client.request(method, path, json=body)
    assert response.status_code == 501
    assert response.json() == {"error": {"code": "NOT_IMPLEMENTED", "message": "This operation awaits backend integration"}}


@pytest.mark.parametrize("body", [
    {"amount": 2, "reason": "Service", "event_id": "event-test"},
    {"amount": 0, "reason": "Service"},
    {"amount": True, "reason": "Service"},
    {"amount": 1, "reason": "   "},
    {"amount": 1, "reason": "Service", "awarded_at": "2026-01-06T00:00:00Z"},
])
def test_invalid_awards_are_400_without_echoing_payload(app, client, body):
    sign_in(app)
    response = client.post("/members/member-test/points", json=body)
    assert response.status_code == 400
    assert set(response.json()) == {"error"}
    assert "Service" not in response.text


def test_eventless_multi_point_award_is_valid_input(app, client):
    sign_in(app)
    assert client.post("/members/member-test/points", json={"amount": 5, "reason": "Chapter service"}).status_code == 501


@pytest.mark.parametrize("query", ["limit=0", "limit=101", "scope=semester", "scope=all_time&year=2026", "scope=semester&term=summer&year=2026"])
def test_bad_pagination_or_semester_selection(app, client, query):
    sign_in(app)
    assert client.get("/leaderboard?" + query).status_code == 400


def test_naive_event_time_and_malformed_json(app, client):
    sign_in(app)
    assert client.post("/events", json={"name": "Meeting", "starts_at": "2026-12-10T18:00:00"}).status_code == 400
    assert client.post("/events", content="{broken", headers={"Content-Type": "application/json"}).status_code == 400


@pytest.mark.parametrize("body", [
    {}, {"member_ids": []}, {"member_ids": ["member-test"] * 101},
    {"member_ids": ["bad/id"]}, {"member_ids": ["member-test"], "recorded_at": "2026-01-01T00:00:00Z"},
])
def test_invalid_attendance_selection(app, client, body):
    sign_in(app)
    assert client.post("/events/event-test/attendance", json=body).status_code == 400


def test_event_codes_are_removed(app, client):
    sign_in(app)
    assert client.post("/events", json={"name": "Meeting", "starts_at": "2026-12-10T18:00:00Z", "check_in_code": "OLD_CODE"}).status_code == 400
    assert client.post("/events/event-test/check-in", json={"check_in_code": "OLD_CODE"}).status_code == 404


def test_error_envelopes_and_no_internal_leak(app, client):
    @app.get("/_test/crash")
    def crash():
        raise RuntimeError("sensitive-internal-value")

    @app.get("/_test/conflict")
    def conflict():
        raise APIError(409, "ALREADY_AWARDED", "Member already received this event point")

    assert client.get("/missing").json()["error"]["code"] == "NOT_FOUND"
    assert client.post("/health").status_code == 405
    assert client.get("/_test/conflict").status_code == 409
    response = client.get("/_test/crash")
    assert response.status_code == 500
    assert "sensitive" not in response.text


def test_openapi_matches_normalized_validation(client):
    schema = client.get("/openapi.json").json()
    assert len(schema["paths"]) == 11
    assert "422" not in schema["paths"]["/events"]["post"]["responses"]
    assert schema["paths"]["/events"]["post"]["responses"]["400"]


def test_configuration_comes_from_environment(monkeypatch):
    monkeypatch.setenv("AWS_REGION", "test-region")
    monkeypatch.setenv("CORS_ORIGINS", '["http://localhost:5173"]')
    settings = Settings()
    assert settings.aws_region == "test-region"
    client = TestClient(create_app(settings))
    response = client.options("/events", headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST"})
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"

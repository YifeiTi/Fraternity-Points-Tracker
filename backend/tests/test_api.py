import runpy
from decimal import Decimal
from unittest.mock import MagicMock, call, patch

import pytest
from fastapi.testclient import TestClient
from botocore.exceptions import ClientError
from backend.auth import Principal, authenticate
from backend.errors import APIError
# These are HTTP scaffold tests; never create real AWS clients at import time.
with patch("boto3.resource"), patch("boto3.client"):
    from backend import api as routes
    from backend.main import create_app
from backend.settings import Settings


EVENT = {"event_id": "event-test", "name": "Meeting", "starts_at": "2026-12-10T18:00:00+00:00", "capacity": Decimal(2), "registered_count": Decimal(0)}
MEMBER = {"member_id": "member-test", "display_name": "Test Member", "identity_reference": "member-test", "role": "member", "active": True, "total_points": Decimal(2)}
ATTENDANCE = {"event_id": "event-test", "member_id": "member-test", "event_name": "Meeting", "recorded_at": "2026-12-09T18:00:00+00:00"}


@pytest.fixture
def database(monkeypatch):
    tables = {name: MagicMock() for name in ("events", "members", "attendance", "registrations", "client")}
    for name in ("events", "members", "attendance", "registrations"):
        tables[name].name = f"test-{name}"
        monkeypatch.setattr(routes, f"{name}_table", tables[name])
    monkeypatch.setattr(routes, "client", tables["client"])
    tables["events"].scan.return_value = {"Items": [EVENT]}
    tables["events"].get_item.side_effect = lambda **kwargs: {"Item": EVENT} if kwargs["Key"]["event_id"] == "event-test" else {}
    tables["members"].scan.return_value = {"Items": [MEMBER]}
    tables["members"].get_item.side_effect = lambda **kwargs: {"Item": MEMBER} if kwargs["Key"]["member_id"] == "member-test" else {}
    tables["attendance"].query.return_value = {"Items": [ATTENDANCE]}
    tables["registrations"].get_item.return_value = {}
    tables["registrations"].query.return_value = {"Items": []}
    return tables


@pytest.fixture
def app(database):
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
    assert client.get("/members/another/points").status_code == 404
    assert client.get("/members/another/history").status_code == 404
    assert client.post("/events", json={"name": "Meeting", "starts_at": "2026-12-10T18:00:00Z", "capacity": 2}).status_code == 403
    assert client.get("/members").status_code == 403
    assert client.get("/events/event-test/attendance").status_code == 403
    assert client.post("/events/event-test/attendance", json={"member_ids": ["member-test"]}).status_code == 403
    # Proves 'me' does not resolve as an officer-only member ID.
    response = client.get("/members/me/points")
    assert response.status_code == 200
    assert response.json() == {"member_id": "member-test", "total_points": 2}


def test_inactive_officer_cannot_record_attendance(app, client):
    sign_in(app, active=False)
    assert client.post("/events/event-test/attendance", json={"member_ids": ["member-test"]}).status_code == 403


@pytest.mark.parametrize("method,path", [
    ("POST", "/events/event-test/join"),
    ("POST", "/events/event-test/leave"),
    ("GET", "/events/event-test/registration"),
])
def test_registration_requires_active_members_before_accessing_database(app, client, database, method, path):
    assert client.request(method, path).status_code == 401
    sign_in(app, role="member", active=False)
    assert client.request(method, path).status_code == 403
    assert all(not mock.mock_calls for mock in database.values())


def registration(member_id, status="registered", waitlisted_at="2026-12-09T18:00:00+00:00"):
    row = {"event_id": "event-test", "member_id": member_id, "status": status}
    if status == "waitlist":
        row["waitlisted_at"] = waitlisted_at
    return row


def changed_registration():
    return ClientError({
        "Error": {"Code": "TransactionCanceledException", "Message": "State changed"},
        "CancellationReasons": [{"Code": "ConditionalCheckFailed"}, {"Code": "None"}],
    }, "TransactWriteItems")


def test_join_available_seat_and_capacity_alias(app, client, database):
    sign_in(app, role="member")
    response = client.post("/events/event-test/join")
    assert response.status_code == 200
    assert response.json()["status"] == "registered"
    actions = database["client"].transact_write_items.call_args.kwargs["TransactItems"]
    update = actions[0]["Update"]
    assert update["ExpressionAttributeNames"] == {"#capacity": "capacity"}
    assert "#capacity = :capacity" in update["ConditionExpression"]
    assert "attribute_not_exists(registration_version)" in update["ConditionExpression"]
    assert update["ExpressionAttributeValues"][":count"] == {"N": "1"}
    assert actions[1]["Put"]["Item"]["member_id"] == {"S": "member-test"}


def test_full_join_retries_after_a_concurrent_leave(app, client, database):
    sign_in(app, role="member")
    event = {**EVENT, "registered_count": 2, "registration_version": 4}
    rows = [registration("a"), registration("b")]
    database["events"].get_item.side_effect = lambda **kwargs: {"Item": event.copy()}
    database["registrations"].query.side_effect = lambda **kwargs: {"Items": rows.copy()}

    def concurrent_leave(**kwargs):
        if database["client"].transact_write_items.call_count == 1:
            event.update(registered_count=1, registration_version=5)
            rows.pop()
            raise changed_registration()

    database["client"].transact_write_items.side_effect = concurrent_leave
    response = client.post("/events/event-test/join")
    assert response.status_code == 200
    assert response.json()["status"] == "registered"
    attempts = database["client"].transact_write_items.call_args_list
    assert attempts[0].kwargs["TransactItems"][1]["Put"]["Item"]["status"] == {"S": "waitlist"}
    assert attempts[1].kwargs["TransactItems"][1]["Put"]["Item"]["status"] == {"S": "registered"}
    update = attempts[1].kwargs["TransactItems"][0]["Update"]
    assert update["ExpressionAttributeValues"][":version"] == {"N": "5"}
    assert "registration_version = :version" in update["ConditionExpression"]
    database["registrations"].put_item.assert_not_called()


def test_join_retries_when_another_join_takes_last_seat(app, client, database):
    sign_in(app, role="member")
    database["events"].get_item.side_effect = [
        {"Item": {**EVENT, "registered_count": 1, "registration_version": 1}},
        {"Item": {**EVENT, "registered_count": 2, "registration_version": 2}},
    ]
    database["registrations"].query.side_effect = [
        {"Items": [registration("a")]},
        {"Items": [registration("a"), registration("b")]},
    ]
    database["client"].transact_write_items.side_effect = [changed_registration(), {}]
    response = client.post("/events/event-test/join")
    assert response.status_code == 200
    assert response.json()["status"] == "waitlist"
    assert response.json()["position"] == 1
    update = database["client"].transact_write_items.call_args.kwargs["TransactItems"][0]["Update"]
    assert update["ExpressionAttributeValues"][":count"] == {"N": "2"}


def test_leave_retries_to_include_new_waiter_and_promotes_atomically(app, client, database, monkeypatch):
    sign_in(app, role="member")
    email = MagicMock()
    monkeypatch.setattr(routes, "send_promotion_email", email)
    database["events"].get_item.side_effect = [
        {"Item": {**EVENT, "registered_count": 2, "registration_version": 1}},
        {"Item": {**EVENT, "registered_count": 2, "registration_version": 2}},
    ]
    rows = [registration("member-test"), registration("b")]
    database["registrations"].query.side_effect = [
        {"Items": rows}, {"Items": [*rows, registration("c", "waitlist")]},
    ]

    def concurrent_join(**kwargs):
        email.assert_not_called()
        if database["client"].transact_write_items.call_count == 1:
            raise changed_registration()

    database["client"].transact_write_items.side_effect = concurrent_join
    response = client.post("/events/event-test/leave")
    assert response.status_code == 200
    assert response.json()["promoted_member_id"] == "c"
    actions = database["client"].transact_write_items.call_args.kwargs["TransactItems"]
    assert len(actions) == 3
    assert actions[0]["Update"]["ExpressionAttributeValues"][":count"] == {"N": "2"}
    assert actions[1]["Delete"]["Key"]["member_id"] == {"S": "member-test"}
    assert actions[2]["Update"]["Key"]["member_id"] == {"S": "c"}
    email.assert_called_once_with("c", "event-test")


def test_fifo_promotion_reads_all_pages_from_base_table(app, client, database):
    sign_in(app, role="member")
    database["events"].get_item.side_effect = None
    database["events"].get_item.return_value = {"Item": {**EVENT, "registered_count": 2}}
    continuation = {"event_id": "event-test", "member_id": "z"}
    database["registrations"].query.side_effect = [
        {"Items": [registration("member-test"), registration("later", "waitlist", "2026-12-09T19:00:00+00:00")], "LastEvaluatedKey": continuation},
        {"Items": [registration("oldest", "waitlist")]},
    ]
    response = client.post("/events/event-test/leave")
    assert response.status_code == 200
    assert response.json()["promoted_member_id"] == "oldest"
    calls = database["registrations"].query.call_args_list
    assert calls[1].kwargs["ExclusiveStartKey"] == continuation
    assert all(c.kwargs["ConsistentRead"] and "IndexName" not in c.kwargs for c in calls)
    database["events"].get_item.assert_called_once_with(Key={"event_id": "event-test"}, ConsistentRead=True)


@pytest.mark.parametrize("status,count,expected", [("waitlist", 2, 2), ("registered", 2, 1)])
def test_leave_without_promotion(app, client, database, status, count, expected):
    sign_in(app, role="member")
    database["events"].get_item.side_effect = None
    database["events"].get_item.return_value = {"Item": {**EVENT, "registered_count": count}}
    database["registrations"].query.return_value = {"Items": [registration("member-test", status)]}
    response = client.post("/events/event-test/leave")
    assert response.status_code == 200
    assert response.json()["promoted_member_id"] is None
    actions = database["client"].transact_write_items.call_args.kwargs["TransactItems"]
    assert len(actions) == 2
    assert actions[0]["Update"]["ExpressionAttributeValues"][":count"] == {"N": str(expected)}


def test_duplicate_join_and_missing_leave_do_not_write(app, client, database):
    sign_in(app, role="member")
    database["registrations"].query.return_value = {"Items": [registration("member-test")]}
    assert client.post("/events/event-test/join").status_code == 409
    database["registrations"].query.return_value = {"Items": []}
    assert client.post("/events/event-test/leave").status_code == 404
    database["client"].transact_write_items.assert_not_called()


def test_repeated_conflicts_return_retryable_error(app, client, database):
    sign_in(app, role="member")
    database["client"].transact_write_items.side_effect = changed_registration()
    assert client.post("/events/event-test/join").status_code == 409
    assert database["client"].transact_write_items.call_count == 5


def test_throttling_is_not_mistaken_for_a_full_event(app, client, database):
    sign_in(app, role="member")
    database["client"].transact_write_items.side_effect = ClientError({
        "Error": {"Code": "TransactionCanceledException", "Message": "Throttled"},
        "CancellationReasons": [{"Code": "ThrottlingError"}],
    }, "TransactWriteItems")
    assert client.post("/events/event-test/join").status_code == 500
    assert database["client"].transact_write_items.call_count == 1
    database["registrations"].put_item.assert_not_called()


ENDPOINTS = [
    ("GET", "/events", None, 200),
    ("POST", "/events", {"name": "Meeting", "starts_at": "2026-12-10T18:00:00Z", "capacity": 2}, 201),
    ("GET", "/events/event-test", None, 200),
    ("GET", "/events/event-test/attendance", None, 200),
    ("POST", "/events/event-test/attendance", {"member_ids": ["member-test"]}, 200),
    ("GET", "/members", None, 200),
    ("GET", "/members/me/points", None, 200),
    ("GET", "/members/me/history", None, 200),
    ("GET", "/leaderboard", None, 200),
    ("POST", "/members", {"identity_reference": "existing-sub", "display_name": "Test Member"}, 201),
    ("POST", "/members/member-test/inactivate", None, 200),
]


@pytest.mark.parametrize("method,path,body,status", ENDPOINTS)
def test_implemented_routes_return_success_with_mocked_database(app, client, method, path, body, status):
    sign_in(app)
    response = client.request(method, path, json=body)
    assert response.status_code == status, response.text


def test_member_creation_assigns_role_on_the_server(app, client, database):
    sign_in(app)
    response = client.post("/members", json={"identity_reference": "existing-sub", "display_name": "New Member"})
    assert response.status_code == 201
    item = database["members"].put_item.call_args.kwargs["Item"]
    assert item == {"member_id": "existing-sub", "identity_reference": "existing-sub", "display_name": "New Member", "active": True, "role": "member", "total_points": 0}


def test_member_creation_rejects_role_from_request(app, client, database):
    sign_in(app)
    response = client.post("/members", json={"identity_reference": "existing-sub", "display_name": "New Member", "role": "officer"})
    assert response.status_code == 400
    database["members"].put_item.assert_not_called()


def test_attendance_uses_configured_table_names(app, client, database):
    sign_in(app)
    assert client.post("/events/event-test/attendance", json={"member_ids": ["member-test"]}).status_code == 200
    actions = database["client"].transact_write_items.call_args.kwargs["TransactItems"]
    assert actions[0]["Put"]["TableName"] == "test-attendance"
    assert actions[1]["Update"]["TableName"] == "test-members"


@pytest.mark.parametrize("endpoint", [None, "http://localhost:8001"])
def test_global_clients_use_environment_configuration(monkeypatch, endpoint):
    monkeypatch.setenv("AWS_REGION", "us-east-1")
    monkeypatch.setenv("MEMBERS_TABLE_NAME", "configured-members")
    monkeypatch.setenv("EVENTS_TABLE_NAME", "configured-events")
    monkeypatch.setenv("ATTENDANCE_TABLE_NAME", "configured-attendance")
    monkeypatch.setenv("REGISTRATIONS_TABLE_NAME", "configured-registrations")
    if endpoint is None:
        monkeypatch.delenv("DYNAMODB_ENDPOINT_URL", raising=False)
    else:
        monkeypatch.setenv("DYNAMODB_ENDPOINT_URL", endpoint)
    with patch("boto3.resource") as resource, patch("boto3.client") as client_factory:
        # Execute startup with mocked SDK factories; no app or AWS state is changed.
        runpy.run_path(routes.__file__, run_name="api_configuration_test")
    options = {"region_name": "us-east-1", "endpoint_url": endpoint}
    resource.assert_called_once_with("dynamodb", **options)
    client_factory.assert_called_once_with("dynamodb", **options)
    assert resource.return_value.Table.call_args_list == [call("configured-events"), call("configured-attendance"), call("configured-members"), call("configured-registrations")]


def test_manual_point_giving_and_officer_lookup_are_removed(app, client):
    sign_in(app)
    assert client.post("/members/member-test/points", json={"amount": 5, "reason": "Service"}).status_code == 404
    assert client.get("/members/member-test/points").status_code == 404
    assert client.get("/members/member-test/history").status_code == 404


@pytest.mark.parametrize("capacity", [None, 0, -1, True, 1.5])
def test_invalid_capacity_is_rejected(app, client, capacity):
    sign_in(app)
    body = {"name": "Meeting", "starts_at": "2026-12-10T18:00:00Z"}
    if capacity is not None:
        body["capacity"] = capacity
    assert client.post("/events", json=body).status_code == 400


@pytest.mark.parametrize("query", ["limit=0", "limit=101", "scope=semester", "year=2026"])
def test_bad_pagination_and_removed_filters(app, client, query):
    sign_in(app)
    assert client.get("/leaderboard?" + query).status_code == 400


def test_naive_event_time_and_malformed_json(app, client):
    sign_in(app)
    assert client.post("/events", json={"name": "Meeting", "starts_at": "2026-12-10T18:00:00", "capacity": 2}).status_code == 400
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
        raise APIError(409, "INACTIVE_MEMBER", "Member is inactive")

    assert client.get("/missing").json()["error"]["code"] == "NOT_FOUND"
    assert client.post("/health").status_code == 405
    assert client.get("/_test/conflict").status_code == 409
    response = client.get("/_test/crash")
    assert response.status_code == 500
    assert "sensitive" not in response.text


def test_openapi_matches_normalized_validation(client):
    schema = client.get("/openapi.json").json()
    assert len(schema["paths"]) == 12
    models = schema["components"]["schemas"]
    assert set(models["EventResponse"]["properties"]) == {"event_id", "name", "starts_at", "capacity"}
    assert set(models["AttendanceHistory"]["properties"]) == {"event_id", "event_name", "member_id", "recorded_at"}
    assert "AwardCreate" not in models
    assert "AwardResponse" not in models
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

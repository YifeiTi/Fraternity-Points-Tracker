"""Exercise real HTTP validation against a test-only atomic storage adapter."""
from concurrent.futures import ThreadPoolExecutor
from threading import Lock

import pytest
from fastapi.testclient import TestClient

from backend.auth import Principal, authenticate
from backend.check_in import CheckInEvent, get_attendance_store, hash_code
from backend.errors import APIError
from backend.main import create_app
from backend.schemas import EventResponse


@pytest.fixture(scope="module")
def code_hash():
    return hash_code("CHAPTER26")


class FakeStore:
    def __init__(self, code_hash):
        self.code_hash = code_hash
        self.rows = {}
        self.lock = Lock()
        self.created = None

    def create_event(self, details, code_hash):
        self.created = (details.model_dump(), code_hash)
        return EventResponse(**details.model_dump(), event_id="new-event", attendance_count=0, checked_in=False)

    def get_check_in_event(self, event_id):
        return CheckInEvent(event_id, self.code_hash) if event_id == "event-test" else None

    def record_attendance_once(self, attendance, expected_code_hash):
        with self.lock:
            assert expected_code_hash == self.code_hash
            pair = attendance.member_id, attendance.event_id
            if pair in self.rows:
                raise APIError(409, "ALREADY_CHECKED_IN", "You have already checked in")
            self.rows[pair] = attendance
            return attendance


@pytest.fixture
def setup(code_hash):
    app = create_app()
    store = FakeStore(code_hash)
    app.dependency_overrides[get_attendance_store] = lambda: store
    app.dependency_overrides[authenticate] = lambda: Principal(member_id="member-test", role="member", active=True)
    return app, TestClient(app), store


def test_check_in_records_caller_immediately_and_preserves_duplicate_timestamp(setup):
    _, client, store = setup
    first = client.post("/events/event-test/check-in", json={"check_in_code": "CHAPTER26"})
    assert first.status_code == 201
    assert first.json()["member_id"] == "member-test"
    assert first.json()["recorded_at"]
    again = client.post("/events/event-test/check-in", json={"check_in_code": "CHAPTER26"})
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "ALREADY_CHECKED_IN"
    assert len(store.rows) == 1
    assert store.rows[("member-test", "event-test")].model_dump(mode="json") == first.json()


@pytest.mark.parametrize("body,status", [
    ({"check_in_code": "WRONGCODE"}, 403),
    ({"check_in_code": "chapter26"}, 403),
    ({"check_in_code": "CHAPTER26", "member_id": "another-member"}, 400),
    ({"check_in_code": "CHAPTER26", "recorded_at": "2026-01-01T00:00:00Z"}, 400),
    ({"check_in_code": ""}, 400), ({"check_in_code": "x" * 65}, 400),
    ({"check_in_code": 12345}, 400), ({}, 400),
])
def test_rejected_requests_do_not_record_or_echo_codes(setup, body, status):
    _, client, store = setup
    response = client.post("/events/event-test/check-in", json=body)
    assert response.status_code == status
    assert not store.rows
    assert "CHAPTER26" not in response.text
    assert "WRONGCODE" not in response.text


def test_missing_event_and_legacy_event_without_code(setup):
    _, client, store = setup
    assert client.post("/events/missing/check-in", json={"check_in_code": "CHAPTER26"}).status_code == 404
    store.code_hash = None
    response = client.post("/events/event-test/check-in", json={"check_in_code": "CHAPTER26"})
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "CHECK_IN_UNAVAILABLE"
    assert not store.rows


def test_officer_creates_event_with_hash_not_public_code(setup):
    app, client, store = setup
    body = {"name": "Chapter", "starts_at": "2026-12-10T18:00:00Z", "check_in_code": "CHAPTER26"}
    assert client.post("/events", json=body).status_code == 403
    app.dependency_overrides[authenticate] = lambda: Principal(member_id="officer-test", role="officer", active=True)
    response = client.post("/events", json=body)
    assert response.status_code == 201
    assert "check_in_code" not in response.json()
    details, encoded = store.created
    assert "check_in_code" not in details
    assert "CHAPTER26" not in encoded
    assert encoded.startswith("pbkdf2_sha256$")
    assert "capacity" not in response.json()


def test_removed_routes_are_not_exposed(setup):
    _, client, _ = setup
    for suffix in ("join", "leave", "attendance"):
        assert client.post(f"/events/event-test/{suffix}", json={"member_id": "other"}).status_code == 404


def test_two_simultaneous_check_ins_only_insert_once(setup):
    _, client, store = setup
    with ThreadPoolExecutor(max_workers=2) as pool:
        statuses = list(pool.map(lambda _: client.post("/events/event-test/check-in", json={"check_in_code": "CHAPTER26"}).status_code, range(2)))
    assert sorted(statuses) == [201, 409]
    assert len(store.rows) == 1


def test_auth_required_even_with_correct_code(code_hash):
    app = create_app()
    store = FakeStore(code_hash)
    app.dependency_overrides[get_attendance_store] = lambda: store
    client = TestClient(app)
    assert client.post("/events/event-test/check-in", json={"check_in_code": "CHAPTER26"}).status_code == 401
    app.dependency_overrides[authenticate] = lambda: Principal(member_id="member-test", role="member", active=False)
    assert client.post("/events/event-test/check-in", json={"check_in_code": "CHAPTER26"}).status_code == 403
    assert not store.rows

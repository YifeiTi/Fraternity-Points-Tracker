"""Event-code validation and a storage boundary; no database keys or AWS clients."""
from dataclasses import dataclass, field
from datetime import datetime, timezone
import hashlib
import secrets
from typing import Protocol

from backend.errors import APIError
from backend.schemas import AttendanceResponse, CheckInRequest, EventCreate, EventDetails, EventResponse


@dataclass(frozen=True)
class CheckInEvent:
    event_id: str
    # Missing for legacy events until an officer configures a code explicitly.
    check_in_code_hash: str | None = field(default=None, repr=False)


class AttendanceStore(Protocol):
    """Implement against existing events/attendance storage; no registration data.

    TODO(yifei): Choose keys/access patterns and implement these operations.
    """
    def create_event(self, details: EventDetails, code_hash: str) -> EventResponse:
        """Insert a NEW event without overwriting existing data; persist hash only."""
        ...

    def get_check_in_event(self, event_id: str) -> CheckInEvent | None:
        ...

    def record_attendance_once(self, attendance: AttendanceResponse, expected_code_hash: str) -> AttendanceResponse:
        """Atomic commit: event must still exist, member must still be active,
        code hash unchanged, and member/event pair absent.
        Preserve prior attendance; never overwrite its timestamp or change points.
        Increment count only with a successful insert. Raise APIError with 404
        EVENT_NOT_FOUND, 403 FORBIDDEN, 403 INVALID_EVENT_CODE, 409 ALREADY_CHECKED_IN,
        as appropriate.
        TODO(yifei): Implement concurrency control using the chosen data model.
        """
        ...


class UnimplementedAttendanceStore:
    def create_event(self, details: EventDetails, code_hash: str) -> EventResponse:
        raise NotImplementedError("TODO(yifei): Persist new event and code hash")

    def get_check_in_event(self, event_id: str) -> CheckInEvent | None:
        raise NotImplementedError("TODO(yifei): Load existing event and code hash")

    def record_attendance_once(self, attendance: AttendanceResponse, expected_code_hash: str) -> AttendanceResponse:
        raise NotImplementedError("TODO(yifei): Atomically insert unique attendance and update count")


def get_attendance_store() -> AttendanceStore:
    return UnimplementedAttendanceStore()


def hash_code(code: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", code.encode(), bytes.fromhex(salt), 600_000)
    return f"pbkdf2_sha256$600000${salt}${digest.hex()}"


def verify_code(code: str, encoded: str) -> bool:
    try:
        algorithm, iterations, salt, expected = encoded.split("$")
        if algorithm != "pbkdf2_sha256" or iterations != "600000" or len(salt) != 32 or len(expected) != 64:
            return False
        digest = hashlib.pbkdf2_hmac("sha256", code.encode(), bytes.fromhex(salt), 600_000)
        return secrets.compare_digest(digest, bytes.fromhex(expected))
    except (ValueError, TypeError):
        return False


def create_event_record(body: EventCreate, store: AttendanceStore) -> EventResponse:
    details = EventDetails(name=body.name, starts_at=body.starts_at)
    return store.create_event(details, hash_code(body.check_in_code.get_secret_value()))


def check_in_member(event_id: str, body: CheckInRequest, member_id: str, store: AttendanceStore) -> AttendanceResponse:
    event = store.get_check_in_event(event_id)
    if event is None:
        raise APIError(404, "EVENT_NOT_FOUND", "Event not found")
    if not event.check_in_code_hash:
        raise APIError(409, "CHECK_IN_UNAVAILABLE", "An officer must configure this event's check-in code")
    if not verify_code(body.check_in_code.get_secret_value(), event.check_in_code_hash):
        raise APIError(403, "INVALID_EVENT_CODE", "Incorrect event code")
    attendance = AttendanceResponse(event_id=event_id, member_id=member_id, recorded_at=datetime.now(timezone.utc))
    return store.record_attendance_once(attendance, event.check_in_code_hash)

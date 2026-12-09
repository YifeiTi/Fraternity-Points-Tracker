# Event Point Tracker API

Updated 2026-12-08: scoped to the RFC demo. Each officer-recorded event attendance
counts as one point. Paths are relative to the API base URL.

## Demo scope and current status

The required demo is: Cognito login; an officer creates an event with capacity 2;
three members join and the third is waitlisted; the officer records attendance;
a registered member leaves and the oldest waitlisted member is promoted and
emailed; members view points, history, and rankings; the team shows DynamoDB
records and the CloudWatch dashboard.

The browser mock currently covers event creation, officer attendance, one point
per attendance, member history, all-time rankings, and add/inactivate member
controls from the RFC summary. It is a UI preview, not proof of AWS persistence.

Backend route handlers and Cognito authentication remain explicit student-owned
stubs. Missing credentials return 401; supplied bearer credentials reach the
unfinished auth boundary and return 501. Registration, capacity enforcement,
FIFO promotion, and email integration are still required for the full RFC demo.
Their route contract and implementation remain TODO(yifei).

The API and frontend retain the AWS integration boundaries described in
[architecture.md](architecture.md). Simplifying the UI does not replace the
planned AWS stack with a browser-only application.

## Endpoint contract

These are HTTP interfaces, not implemented database operations.

| Method | Path | Role | Behavior |
| --- | --- | --- | --- |
| GET | `/health` | Public | Process readiness; returns `{"status":"ok"}` |
| GET | `/events` | Member | Page of events, sorted by start time then event ID |
| POST | `/events` | Officer | Create from `{name, starts_at, capacity}`; returns Event with 201 |
| GET | `/events/{event_id}` | Member | Event information |
| GET | `/members` | Officer | Page of active members for attendance selection |
| GET | `/events/{event_id}/attendance` | Officer | Page of recorded attendance, including now-inactive members |
| POST | `/events/{event_id}/attendance` | Officer | Record `{member_ids: [...]}`; each attendance represents one point; returns attendance records with 200 |
| GET | `/members/me/points` | Member | Caller's all-time `{member_id, total_points}` |
| GET | `/members/me/history` | Member | Page of caller's event attendance history; each row represents one point |
| GET | `/leaderboard` | Member | Page of all-time attendance-point rankings |
| POST | `/members` | Officer | Link an existing account using `{identity_reference, display_name}`; returns Member with 201 |
| POST | `/members/{member_id}/inactivate` | Officer | Return `{member_id, active: false}`; preserve attendance and earned points |

Manual point-giving and officer lookup of another member's detailed point/history
records have been removed. There are no semester filters or event-code check-in
routes. Event responses contain event information only: attendance counts and
caller attendance flags are not required by the demo. Participation appears in
the member's history.

## Payloads and validation

- **Event:** `{event_id, name, starts_at, capacity}`. Capacity is a required positive
  whole number; accepting it does not implement registration or capacity enforcement.
- **Roster member:** `{member_id, display_name, active}`; active members only, without
  account identity references. Sort by display name, then member ID.
- **Member:** `{member_id, identity_reference, display_name, active}`. Member creation
  links an existing Cognito account; it does not create that account.
- **Attendance:** `{event_id, member_id, recorded_at}`.
- **Attendance history:** `{event_id, event_name, member_id, recorded_at}`, sorted by
  recording time newest first, then event ID ascending.
- **Leaderboard entry:** `{member_id, display_name, active, total_points}`, sorted by
  descending points, case-insensitive display name, then member ID.
- **Page:** `{items: [...], next_cursor: string or null}`. List endpoints accept
  `limit` (default 20, range 1-100) and an optional `cursor` (1-2048 characters).
  Return cursors unchanged to the same endpoint. Invalid/mismatched cursors: 400.
  TODO(yifei): choose cursor handling for the persistence implementation.
- Bodies reject unknown fields. Text is trimmed and contains 1-200 characters.
  Identifiers contain 1-128 letters, digits, underscores, or hyphens; the member ID
  `me` is reserved. Timestamps require a UTC offset. The server generates IDs and
  recording timestamps.

## Attendance and points

1. An officer loads active members and the selected event's recorded attendance.
   Existing attendees stay checked and disabled.
2. Submit 1-100 member IDs. The verified officer is the actor; selected IDs identify
   attendees. Validate the entire selection against current server data.
3. Return one attendance record per distinct selected member. Existing records
   retain their original timestamps; retries do not add another attendance or point.
   Unselected attendance is preserved.
4. Each unique member/event attendance counts as exactly one point immediately.
   Registration and waitlisting earn no points. There is no separate point-write
   request, amount, or reason.
5. Inactive members retain past attendance and ranking points, but cannot receive
   new attendance or authenticate as active members.

Missing event/member: 404; inactive selected member: 409 INACTIVE_MEMBER; empty or
invalid selection, more than 100 IDs, or a client-supplied timestamp/amount: 400.
TODO(yifei): implement persistence and concurrency-safe recording/point totals.

## Authentication and errors

Member means an authenticated active chapter member; officers can also use member
routes. Officer routes require the officer role. Caller identity comes from the
verified Cognito token, never a request body's member ID.

Errors use `{error: {code, message}}`. Missing authentication: 401; insufficient role
or inactive caller: 403; bad input: 400; missing resource: 404; conflict: 409;
throttling: 429; unexpected failure: 500 INTERNAL_ERROR; unfinished integration:
501 NOT_IMPLEMENTED. Validation errors never echo submitted bodies.

Backend Cognito, DynamoDB operations, registration/waitlist rules, notifications,
and AWS deployment are unfinished integration work. The mock never bypasses
backend authentication.

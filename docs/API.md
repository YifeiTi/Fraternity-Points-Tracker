# Event Point Tracker API

Updated 2026-12-08: added current implementation status and a student implementation
roadmap. Officers record attendance by selecting active members; event-code self
check-in has been removed. Paths are relative to the API base URL.
This is an HTTP contract; it does not specify DynamoDB keys or access patterns.

## Current implementation status

The endpoint table below describes the target behavior. Route declarations do not
mean that their business behavior is implemented.

| Area | Current state |
| --- | --- |
| Public health | `GET /health` returns `200` with `{status: "ok"}`; it does not check DynamoDB or Cognito connectivity. |
| HTTP interfaces | `backend/api.py` declares the routes; `backend/schemas.py` defines request/response models and validation. Role guards and consistent error responses are scaffolded. |
| Backend authentication | `backend/auth.py` has an unfinished Cognito/member lookup boundary. Missing credentials return `401`; supplied bearer credentials reach the unfinished boundary and return `501`. Real token validation is not implemented. |
| Business persistence | Every business handler in `backend/api.py` is a `TODO(yifei)` stub. After authentication succeeds, these handlers still return `501 NOT_IMPLEMENTED`. No real event, membership, attendance, award, or ranking operations are implemented. |
| Frontend | The browser demo uses in-memory mock data. The HTTP adapter exists, but real Cognito sign-in in `frontend/src/auth.ts` remains unfinished. Demo behavior does not verify backend integration. |
| Registration and waitlist | Capacity, registration, FIFO waitlisting, promotion, and notifications remain planned student-owned work. Their HTTP contract is not defined in the endpoint table below. |

## Implementation roadmap

This is a suggested order for Yifei's implementation, not an additional API
contract. Database design, authentication, concurrency, and integration tests
remain student-owned under `AGENTS.md`.

1. **Plan the first event flow.** Review the existing event payloads and describe
   what creating, listing, and viewing an event must read or write. Choose the
   DynamoDB data model and access patterns yourself before replacing the stubs.
   Account for the attendance fields already required by `EventResponse`.
2. **Persist and retrieve events.** Start with `POST /events`, then `GET /events`
   and `GET /events/{event_id}`. Match the existing response models, pagination,
   ordering, and error contract. Finish this small flow before expanding to
   attendance or points.
3. **Connect backend authentication.** Implement Cognito verification and chapter
   member/role/activity resolution in `backend/auth.py`. This can proceed alongside
   the event flow and is required before exercising protected routes with real
   requests. Caller identity must come from the verified token.
4. **Support membership and officer attendance.** Complete member creation,
   active-member listing, attendance listing, and officer recording of selected
   members. Verify authorization, invalid selections, and preservation of existing
   attendance and timestamps on retries. Keep attendance separate from awards.
5. **Add points, history, and rankings.** Implement awards and member totals/history,
   then all-time and semester leaderboard queries. Verify event-award uniqueness,
   date boundaries, ordering, and pagination. Complete member inactivation with
   the retention behavior documented below.
6. **Verify the real application flow.** Connect frontend Cognito sign-in, session,
   sign-out, and token refresh; use the existing HTTP adapter against the backend.
   Add student-written database/auth integration tests and verify officer attendance
   followed by a separate award appearing in the member's points and history.
7. **Handle registration and FIFO waitlisting as a separate milestone.** Clarify
   the HTTP contract before adding capacity, join/leave behavior, promotion, and
   notification integration. Registration must remain distinct from attendance.

The next focused milestone is one persisted event creation/list/detail flow,
with backend authentication available for real protected requests. AWS deployment
and teammate-owned infrastructure work should be coordinated separately.

## Endpoint contract

| Method | Path | Role | Behavior |
| --- | --- | --- | --- |
| GET | `/health` | Public | Process readiness; `{status: "ok"}` |
| GET | `/events` | Member | Page of events with attendance count and caller attendance status |
| POST | `/events` | Officer | Create event from `{name, starts_at}`; returns Event with `201` |
| GET | `/events/{event_id}` | Member | Event details and caller attendance status |
| GET | `/members` | Officer | Page of active members for attendance selection |
| GET | `/events/{event_id}/attendance` | Officer | Page of existing attendance, including records for now-inactive members |
| POST | `/events/{event_id}/attendance` | Officer | Record `{member_ids: [...]}`; returns an array of attendance records with `200` |
| POST | `/members/{member_id}/points` | Officer | Award `{amount, reason, event_id?}`; returns Award with `201` |
| GET | `/members/me/points` | Member | Caller's all-time `{member_id, total_points}` |
| GET | `/members/me/history` | Member | Page of caller's awards |
| GET | `/members/{member_id}/points` | Officer | Member's retained all-time points, including inactive members |
| GET | `/members/{member_id}/history` | Officer | Page of member's retained awards, including inactive members |
| GET | `/leaderboard` | Member | Page of all-time or semester rankings |
| POST | `/members` | Officer | Create chapter record from `{identity_reference, display_name}`; returns Member with `201` |
| POST | `/members/{member_id}/inactivate` | Officer | Return `{member_id, active: false}` and preserve attendance/awards |

## Officer attendance

1. Load every page of active members and the selected event's attendance.
2. Show active members as a checklist; already recorded attendees stay checked
   and disabled. Their existing records are not replaced by the selection.
3. Submit 1-100 member IDs. The authenticated officer is the actor; these IDs
   identify the attendees, not the caller. The server must validate its own event,
   membership, and active-status data rather than trusting the displayed roster.
4. Return `{event_id, member_id, recorded_at}` for each distinct selected member.
   Repeated submissions return existing records without changing their original
   timestamps or counting them again. Unselected attendance is preserved.
5. Attendance does not award points. Officers award points separately.

Missing event/member: `404`; inactive selected member: `409 INACTIVE_MEMBER`;
invalid or empty selection, more than 100 IDs, or a supplied timestamp: `400`.
Validate the complete selection before success; do not report successful recording
for an invalid batch. Failure/retry handling and concurrency-safe persistence
remain `TODO(yifei)`; no database transaction implementation is supplied.

The member Events view is read-only. The old `/events/{event_id}/check-in` route
is removed (`404`), and event creation rejects `check_in_code` as an unknown field.
The `checked_in` response field is retained for compatibility and now means the
caller has an officer-recorded attendance entry. The UI labels it **Attended**.

## Payloads, validation, and pagination

- **Event:** `{event_id, name, starts_at, attendance_count, checked_in}`. Event lists
  sort by `starts_at`, then event ID. Counts reflect actual attendance.
- **Roster member:** `{member_id, display_name, active}`; only active members.
  Account identity references are excluded. Sort by display name, then member ID.
- **Member creation response:** `{member_id, identity_reference, display_name, active}`.
  This links an existing Cognito identity; it does not create a Cognito account.
- **Award:** `{award_id, member_id, amount, reason, event_id, awarded_at}`.
  `event_id` is null for an independent award. History sorts newest first, with
  award ID breaking timestamp ties.
- **Page:** `{items: [...], next_cursor: string or null}`. All list endpoints accept
  `limit` (default 20, range 1-100) and optional `cursor` (1-2048 characters).
  Return cursors unchanged with the same filters. Invalid/mismatched cursors: `400`.
  `TODO(yifei)`: Define cursor handling for the chosen persistence model.
- Bodies reject unknown fields. Text is trimmed and must contain 1-200 characters.
  Identifiers contain 1-128 letters, digits, underscores, or hyphens. The member ID
  `me` is reserved for caller routes. HTTP clients URL-encode IDs and cursors.
- Timestamps require a UTC offset. The server generates `recorded_at`, `awarded_at`,
  and IDs. Point amounts are positive integers, excluding booleans.

## Points and ranking rules

- At most one point total per member per event. Event-linked awards require amount
  `1`; another award for the same member/event returns `409 ALREADY_AWARDED`.
  Independent awards can have larger positive integer amounts and can repeat.
- Inactive members retain attendance and awards and remain visible in rankings.
  They cannot receive new attendance or awards.
- Leaderboard query: `scope=all_time` (default), or
  `scope=semester&term=winter|spring&year=YYYY`. Semester requires term and year
  (1900-9999); all-time rejects them. Invalid selections: `400`.
- Semester totals use award date in `America/New_York`, including independent
  awards. Winter is August 20-December 15; spring is January 6-April 30, inclusive.
  Other dates count toward all-time totals only.
- Rank by descending points, then case-insensitive display name, then member ID.
  Pagination follows filtering and ordering.

## Authentication and unfinished implementation

Member means an authenticated active chapter member; officers can also use member
routes. Officer routes require the officer role. Caller identity comes from the
verified Cognito token. Ordinary members cannot read the roster or record attendance.
Literal `/members/me/...` routes precede parameterized member routes.

Errors use `{error: {code, message}}`. Missing authentication: `401`; insufficient
role or inactive caller: `403`; bad input: `400`; missing resource: `404`; conflict:
`409`; throttled: `429`; unexpected failure: `500 INTERNAL_ERROR`.
Validation errors never echo submitted bodies.

Cognito and all business persistence remain explicit `TODO(yifei)` stubs. Protected
routes return `401` without credentials and `501 NOT_IMPLEMENTED` at unfinished
boundaries; the demo never bypasses backend authentication. Yifei must implement
persistence, concurrency guarantees, member mapping, and point-award uniqueness.

Capacity, registration, FIFO waitlisting, promotion, and notification integration
remain separate student-owned work. This attendance change does not implement or
remove that planned workflow and does not turn registration into attendance.

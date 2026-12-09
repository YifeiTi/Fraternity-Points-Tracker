# Event Point Tracker API

Updated 2026-12-07: officers record attendance by selecting active members.
Event-code self check-in has been removed. Paths are relative to the API base URL.
This is an HTTP contract; it does not specify DynamoDB keys or access patterns.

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

Cognito access-token validation is implemented in Yueye's security branch.
Protected routes return `401` for missing/invalid tokens when configured;
missing Cognito configuration or `MEMBERS_TABLE_NAME` returns `501`.
The agreed member key is `member_id = Cognito sub`; authentication performs a
strongly consistent GetItem. Yifei's member-creation implementation must store that
key, matching `identity_reference`, lowercase `role`, and boolean `active`.
Unknown members and insufficient roles return `403`; malformed member records
return a safe `500`. Member creation is still a business-persistence stub.
Business persistence, concurrency guarantees, and point-award uniqueness remain
unfinished. See [security integration](security-integration.md).

Capacity, registration, FIFO waitlisting, promotion, and notification integration
remain separate student-owned work. This attendance change does not implement or
remove that planned workflow and does not turn registration into attendance.

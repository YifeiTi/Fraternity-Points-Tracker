# Event Point Tracker API

Status: **Approved for scaffolding by Yifei on 2026-12-04.** Paths are relative
to the configured API base URL. Payload details below make the approved behavior
concrete without specifying storage keys or Cognito validation.
Updated 2026-12-07: members self check in using event codes; capacity limits removed.

## Endpoint contract

| Method | Path | Auth required | One-line description | Error cases |
| --- | --- | --- | --- | --- |
| GET | `/health` | none | Report that the API process is running, without checking AWS dependencies. | None of the listed application errors. |
| GET | `/events` | member | List events with attendance counts and the caller's check-in status. | 400 invalid query; 401; 403; 429 |
| POST | `/events` | officer | Create an event with a name, scheduled time, and private check-in code. | 400 invalid event data; 401; 403; 429 |
| GET | `/events/{event_id}` | member | Get event details and the caller's check-in status. | 400 malformed identifier; 401; 403; 404 event not found; 429 |
| POST | `/events/{event_id}/check-in` | member | Validate the event code and immediately record attendance for the authenticated member. | 400 malformed identifier or code/body; 401; 403 inactive member or incorrect code; 404 event not found; 409 already checked in or code not configured; 429 |
| POST | `/members/{member_id}/points` | officer | Award points with a reason and optional event reference, limited to one point total per member per event. | 400 invalid award data or event-linked amount other than 1; 401; 403; 404 member or referenced event not found; 409 member inactive or member already awarded a point for this event; 429 |
| GET | `/members/me/points` | member | Get the authenticated member's total points. | 401; 403; 429 |
| GET | `/members/me/history` | member | List the authenticated member's point awards with amounts, reasons, timestamps, and event references when present. | 400 invalid query; 401; 403; 429 |
| GET | `/members/{member_id}/points` | officer | Get a specified member's total points, including an inactive member's retained total. | 400 malformed identifier; 401; 403; 404 member not found; 429 |
| GET | `/members/{member_id}/history` | officer | List a specified member's point awards, including an inactive member's retained history. | 400 invalid query or malformed identifier; 401; 403; 404 member not found; 429 |
| GET | `/leaderboard` | member | List all-time or semester point totals counted by award date, including inactive members, descending by points and alphabetically for ties. | 400 invalid scope or semester selection; 401; 403; 429 |
| POST | `/members` | officer | Add a chapter member record using an identity reference and display name. | 400 invalid member data; 401; 403; 409 member already exists; 429 |
| POST | `/members/{member_id}/inactivate` | officer | Mark a member inactive, blocking future check-ins while preserving attendance and point history. | 400 malformed identifier; 401; 403; 404 member not found; 409 member already inactive; 429 |

## Shared semantics

- `member` means an authenticated, active chapter member; officers can also use
  member endpoints. `officer` additionally requires the officer role. Self-service
  endpoints identify the caller through authentication, not a caller-supplied
  member ID.
- `401` means missing or invalid authentication. `403` means an authenticated
  caller is inactive, lacks chapter membership, or lacks the required role.
  `429` means a request was rate limited; the enforcing layer is not designed here.
- `400` means invalid request data, including malformed JSON, invalid fields,
  query parameters, or identifiers. The future FastAPI scaffold should normalize
  request validation failures to `400` rather than its default `422`.
- `404` means a referenced resource does not exist. `409` means the request
  conflicts with the current resource state. Duplicate attendance returns
  `409 ALREADY_CHECKED_IN`; an event without a configured code returns
  `409 CHECK_IN_UNAVAILABLE`. Incorrect codes return `403 INVALID_EVENT_CODE`.
- Success statuses: `201` for creating an event, member, attendance record, or
  point award; `200` for reads and inactivation. Health returns `{"status":"ok"}`.
- Application error shape:
  `{"error":{"code":"EVENT_NOT_FOUND","message":"Event not found"}}`.
  Codes are stable machine-readable strings; messages contain no secrets or
  internal exception details. Gateway-generated responses need separate
  integration work before the same shape can be guaranteed there.
- Resource IDs are opaque API values. They do not specify DynamoDB keys, indexes,
  or access patterns. Identifiers contain 1–128 letters, digits, underscores, or
  hyphens. Generated member IDs must not use the reserved literal `me`.
- During scaffolding, unfinished operations return `501 NOT_IMPLEMENTED` using
  the same error envelope. Missing authentication returns `401`; supplied tokens
  reach the Cognito stub and return `501`, never authenticated success. Unexpected
  failures return `500 INTERNAL_ERROR` without exception details.

## Decisions supplied by Yifei — updated 2026-12-07

- Officers create events and set a code. Active members submit the code to check
  themselves in immediately. Identity comes only from the authenticated account.
  There is no RSVP, reservation, join/leave, or officer-confirmation step and no
  capacity limit. Inactivation preserves all existing attendance and award history.
- Recording attendance does not award points. Officers award points separately.
- An officer can award at most **one point total per member per event**, across
  all officers and requests. An event-linked award must have amount `1`; another
  award for that member/event conflicts with the existing award. Awards without
  an event are allowed and do not share an artificial "no event" uniqueness rule.
  Positive integer amounts are allowed for these eventless awards.
- The leaderboard supports both all-time and semester views. Inactive members
  may appear, and equal point totals are ordered alphabetically:
  compare display names case-insensitively, then opaque member IDs when names
  also match so ordering is deterministic.
- Semester totals count points by the date they were awarded, including awards
  without an event. An event's date does not determine the award's semester.
  Winter runs from **August 20 through December 15** each year; spring runs from
  **January 6 through April 30** each year. Both start and end dates are included.
  Each semester selection identifies its year. Awards outside these date ranges
  still count toward all-time totals but not toward either semester's total.
- Officers can retrieve any chapter member's points and history. Ordinary
  members retain self-service access only. The `/members/me/...` routes must be
  resolved before the variable `/members/{member_id}/...` routes.

## Member setup and semester boundaries

1. **Member setup:** `POST /members` creates a chapter record
   linked to an existing Cognito account using an opaque identity reference.
   Account setup stays in Yifei's Cognito work; this endpoint does not create an
   account or send an invitation. `TODO(yifei)`: Define the identity reference and
   mapping behind the authentication interface.
2. **Semester timezone:** `America/New_York`. Include the entire end date
   by using an exclusive cutoff at midnight on December 16 for winter and May 1
   for spring, in the selected year and timezone.
3. Member points/history return all-time data; semester selection is supported by
   the leaderboard. Attendance corrections are outside this endpoint list.

## JSON payloads and pagination

Bodies reject unknown fields. Names, identity references, and reasons are trimmed,
nonempty strings of at most 200 characters. Point amounts are positive
integers (booleans are not numbers). Timestamps use ISO 8601 with a UTC offset.
The backend generates IDs, `recorded_at`, and `awarded_at`; clients cannot backdate
awards. A successful member creation sets `active` to `true`.

| Operation | Request body or query | Success body |
| --- | --- | --- |
| Health | None | `{status: "ok"}` |
| Create event | `{name, starts_at, check_in_code}` | Event |
| List/get event | List pagination / path ID | Page of Event / Event |
| Self check-in | `{check_in_code}`; no member ID | `{event_id, member_id, recorded_at}` |
| Award points | `{amount, reason, event_id?: string or null}` | Award |
| Member points | Path or authenticated member | `{member_id, total_points}` |
| Member history | List pagination | Page of Award, newest award first; award ID breaks timestamp ties |
| Leaderboard | List pagination, `scope=all_time` (default) or `scope=semester&term=winter\|spring&year=YYYY` | Page of `{member_id, display_name, active, total_points}` |
| Add member | `{identity_reference, display_name}` | `{member_id, identity_reference, display_name, active}` |
| Inactivate member | No body | `{member_id, active: false}` |

- **Event:** `{event_id, name, starts_at, attendance_count, checked_in}`. `checked_in` is
  a boolean for the authenticated caller; counts reflect actual attendance.
  Event lists sort by `starts_at` ascending, then event ID.
- **Award:** `{award_id, member_id, amount, reason, event_id, awarded_at}`.
  An eventless award has `event_id: null`.
- **Page:** `{items: [...], next_cursor: string or null}`. All list endpoints accept
  `limit` (default 20, range 1–100) and optional `cursor` (1–2048 characters).
  Treat cursors as opaque: return them unchanged with the same filters on the next
  request. `null` means no next page. Invalid or mismatched cursors return `400`.
  `TODO(yifei)`: Implement cursor encoding/validation for the chosen access patterns.
- Semester scope requires both `term` and `year` (1900–9999); all-time scope rejects
  either field. Invalid combinations return `400`. Pagination is applied after
  ordering/filtering. HTTP clients must URL-encode identifiers and cursors.
- Point uniqueness is enforced across requests/officers, not merely by validating
  an award amount of 1. The backend implementation must enforce this atomically.

## Reserved implementation boundaries

- `TODO(yifei)`: Supply persistence interfaces and their implementations after
  deciding DynamoDB partition/sort keys, GSIs, and access patterns. This contract
  does not prescribe any of them.
- `TODO(yifei)`: Implement Cognito JWT validation, caller-to-member mapping, and
  role enforcement behind an authentication interface.
- `TODO(yifei)`: Implement `AttendanceStore` in `backend/check_in.py` against your
  existing event and attendance storage. A unique atomic insert must reject an
  existing member/event attendance pair, preserve its timestamp, and update the
  attendance count only once. Recheck event existence, member activity, and the
  expected code hash at commit time. The scaffold implements code validation, not
  DynamoDB transactions or keys.
- `TODO(yifei)`: Define retry/idempotency behavior for point awards. Duplicate
  check-ins return `409` and never overwrite earlier attendance.
- No Terraform, ECS/Fargate, networking, security groups, or IAM design is included
  in this draft.

## Code handling and data preservation

`check_in_code` is required when creating an event or checking in: 4-64 ASCII
letters, digits, underscores, or hyphens, case-sensitive. Codes are submitted in
JSON over HTTPS, never URL parameters. No code, hash, member ID input, or client
timestamp is accepted beyond the documented request fields. Codes/hashes are not
returned in create/list/get event responses. Request bodies must not be logged;
Gateway throttling remains infrastructure work.

The backend hashes newly configured codes using salted PBKDF2-SHA256 and compares
the submitted code on the server. `SecretStr` redacts model representations.
Members cannot supply another member's ID or backdate attendance. No check-in
window is inferred from `starts_at`; this contract does not yet define expiry.

Existing database tables, keys, SQL models, Alembic migrations, and records are
unchanged. No registrations table or migration is introduced. See
[architecture.md](architecture.md#model-changes-and-existing-data) for the additive
adapter changes and treatment of legacy events without a configured code.

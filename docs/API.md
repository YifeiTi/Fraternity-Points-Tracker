# Event Point Tracker API — DRAFT

Status: **DRAFT — awaiting Yifei's approval.** This document proposes the API
surface for Task 1. Backend, frontend, infrastructure, and other scaffolding must
wait for approval. Paths are relative to the configured API base URL.

## Endpoint contract

| Method | Path | Auth required | One-line description | Error cases |
| --- | --- | --- | --- | --- |
| GET | `/health` | none | Report that the API process is running, without checking AWS dependencies. | None of the listed application errors. |
| GET | `/events` | member | List events with capacity and registration/waitlist counts. | 400 invalid query; 401; 403; 429 |
| POST | `/events` | officer | Create an event with a name, scheduled time, and positive capacity. | 400 invalid event data; 401; 403; 429 |
| GET | `/events/{event_id}` | member | Get event details and the caller's registration or waitlist status. | 400 malformed identifier; 401; 403; 404 event not found; 429 |
| POST | `/events/{event_id}/join` | member | Register the caller if space exists, otherwise place the caller on the waitlist. | 400 malformed identifier; 401; 403; 404 event not found; 409 already registered or waitlisted; 429 |
| POST | `/events/{event_id}/leave` | member | Remove the caller from registration or the waitlist and automatically promote a waiting member if a registered place opens. | 400 malformed identifier; 401; 403; 404 event not found; 409 caller is neither registered nor waitlisted; 429 |
| POST | `/events/{event_id}/attendance` | officer | Record attendance for a member identified in the request body. | 400 invalid attendance data; 401; 403; 404 event or member not found; 409 attendance already recorded or member ineligible under the approved attendance rule; 429 |
| POST | `/members/{member_id}/points` | officer | Award a positive number of points to a member with a reason and an optional event reference. | 400 invalid award data; 401; 403; 404 member or referenced event not found; 409 member inactive or award conflicts with the approved repeat-award rule; 429 |
| GET | `/members/me/points` | member | Get the authenticated member's total points. | 401; 403; 429 |
| GET | `/members/me/history` | member | List the authenticated member's point awards with amounts, reasons, timestamps, and event references when present. | 400 invalid query; 401; 403; 429 |
| GET | `/leaderboard` | member | List member display names and total points in descending point order. | 400 invalid query; 401; 403; 429 |
| POST | `/members` | officer | Add a chapter member record using an identity reference and display name. | 400 invalid member data; 401; 403; 409 member already exists; 429 |
| POST | `/members/{member_id}/inactivate` | officer | Mark a chapter member inactive while retaining their historical records. | 400 malformed identifier; 401; 403; 404 member not found; 409 member already inactive; 429 |

## Shared semantics proposed for approval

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
  conflicts with the current resource state. A full event is **not** an error:
  joining succeeds with a waitlisted status.
- Proposed success statuses: `201` for creating an event, member, attendance
  record, or point award; `200` for reads, joining, leaving, and inactivation.
  Health returns `{"status":"ok"}`. Joining returns `registered` or `waitlisted`;
  leaving confirms removal and whether automatic promotion occurred.
- Proposed application error shape:
  `{"error":{"code":"EVENT_NOT_FOUND","message":"Event not found"}}`.
  Codes are stable machine-readable strings; messages contain no secrets or
  internal exception details. Gateway-generated responses need separate
  integration work before the same shape can be guaranteed there.
- Resource IDs are opaque API values. They do not specify DynamoDB keys, indexes,
  or access patterns. List pagination and detailed payload schemas remain draft
  decisions to settle before implementing models.

## Questions for review before implementation

1. Should waitlist promotion use first-in, first-out order? What happens to an
   inactive member already registered or waiting when an officer inactivates them?
2. Is attendance restricted to registered members, or may officers record walk-ins
   and waitlisted members? Is a correction operation needed?
3. May officers award points more than once for the same member and event, and
   are awards without an event allowed? Should recording attendance also award
   points, or should awards remain a separate officer action?
4. Are member totals, history, and leaderboard rankings all-time, or scoped to a
   semester? Should inactive members appear on the leaderboard, and how should
   tied scores be ordered?
5. Does adding a member only create a chapter record linked to an existing Cognito
   identity, or must it also support an invitation/account-creation flow?
6. Are self-service points/history sufficient, or should officers also be able to
   retrieve another member's points/history? What page size and pagination
   behavior should list endpoints expose?

## Reserved implementation boundaries

- `TODO(yifei)`: Supply persistence interfaces and their implementations after
  deciding DynamoDB partition/sort keys, GSIs, and access patterns. This contract
  does not prescribe any of them.
- `TODO(yifei)`: Implement Cognito JWT validation, caller-to-member mapping, and
  role enforcement behind an authentication interface.
- `TODO(yifei)`: Implement concurrency-safe capacity enforcement, waitlisting,
  and promotion so simultaneous joins/leaves cannot overbook an event or promote
  a member twice. Ordering and eligibility depend on the review decisions above.
- `TODO(yifei)`: Define retry/idempotency behavior for attendance and point awards
  before clients or seed scripts retry writes automatically.
- No Terraform, ECS/Fargate, networking, security groups, or IAM design is included
  in this draft.

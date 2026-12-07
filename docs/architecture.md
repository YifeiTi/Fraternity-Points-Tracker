# Event Point Tracker architecture

This is the **target architecture**, not a claim that AWS infrastructure is deployed.
The working scaffold consists of a Vite browser demo, FastAPI health/validation and
route stubs, and local container configuration. AWS region: `us-east-1`, supplied
through environment configuration.

```mermaid
flowchart LR
    Member[Member or officer browser]
    S3[S3 - frontend assets]
    Cognito[Cognito - sign-in and tokens]
    Gateway[API Gateway]
    Backend[FastAPI container - ECS Fargate]
    DB[DynamoDB - student-owned data model]
    Lambda[Lambda - notification processing]
    SNS[SNS - chapter notifications]
    Logs[CloudWatch - logs and metrics]

    S3 -->|React app| Member
    Member <-->|Authentication| Cognito
    Member -->|HTTPS and bearer token| Gateway
    Gateway -->|Integration TODO| Backend
    Backend -->|JWT validation TODO| Cognito
    Backend -->|Persistence interface TODO| DB
    Backend -.->|Notification handoff TODO| Lambda
    Lambda -.->|Publish notification TODO| SNS
    SNS -.->|Configured subscriptions| Member
    Gateway --> Logs
    Backend --> Logs
    Lambda --> Logs
```

API Gateway's connection to Fargate, networking, security groups, task setup, IAM,
and Terraform remain Yifei's work. The authentication arrow represents validation
against Cognito's issuer/key material, not a requirement to call Cognito on every
request. No JWT validation implementation is supplied.

The dashed notification path is a proposed responsibility split for the required
Lambda/SNS services. Its trigger, delivery/retry mechanism, and subscriptions remain
`TODO(yifei)`; no DynamoDB stream, index, table layout, IAM policy, or network
topology is prescribed here. S3 asset delivery and CloudWatch configuration also
await the infrastructure implementation. The separate ECR build/push workflow
belongs to a teammate and is not included.

## Walkthrough: event-code self check-in

1. An officer creates an event using `POST /events` with a name, `starts_at`, and
   `check_in_code`. The backend hashes the code before passing it to the event
   storage interface. The response contains no code or hash.
2. At the event, the officer shares the code with members. The app does not show
   private codes retrieved from the API. The built-in mock codes are fictional.
3. A member signs in and submits `{ "check_in_code": "example-code" }` to
   `POST /events/{event_id}/check-in`. There is no client-supplied member ID.
4. API Gateway forwards the request to FastAPI. Yifei's Cognito boundary validates
   authentication and resolves the member identity and active status. Missing or
   invalid authentication returns `401`; an inactive member receives `403`.
5. The backend loads the event via `AttendanceStore`, verifies that it exists,
   and compares the submitted code with its stored hash. A missing event returns
   `404`; a wrong code returns `403 INVALID_EVENT_CODE`. A legacy event without
   a configured code returns `409 CHECK_IN_UNAVAILABLE`.
6. The adapter atomically inserts attendance for the authenticated member/event
   pair, only if none exists. It must recheck event existence, activity, and the
   expected hash at commit time. A duplicate returns `409 ALREADY_CHECKED_IN`
   without changing the original attendance timestamp or count. The student-owned
   adapter implements this guarantee using the chosen database design.
7. Success returns `201` with `event_id`, `member_id`, and server-generated
   `recorded_at`. Attendance is final immediately; no officer confirmation is needed.
   There are no reservations, capacity limits, or automatic point awards.
8. The UI shows **Checked in**. Subsequent event reads include `checked_in: true`
   for that caller and the attendance count. Inactivation blocks future check-ins
   while retaining past attendance and point history.
9. CloudWatch receives service logs/metrics once configured, excluding codes,
   hashes, bearer tokens, and unnecessary member data. The proposed Lambda/SNS
   integration remains separate infrastructure work.

Members self check in; officers award points separately. Recording attendance never
changes points. Event awards are limited to one point total per member/event;
eventless positive integer awards are allowed. Semester rankings use the award
date in `America/New_York`: winter August 20–December 15 and spring January
6–April 30, inclusive. Awards outside those ranges still count toward all-time totals.

## Local development

The browser mock needs only Node.js. In API mode the browser targets the configured
API base URL. Docker Compose runs FastAPI on host port 8000 and disposable DynamoDB
Local on host port 8001; backend-to-DynamoDB traffic uses
`http://dynamodb-local:8000`. Compose does not create tables, and the backend does
not initialize an AWS client or contact DynamoDB until Yifei implements persistence.

## Model changes and existing data

These are API/adapter changes; no database migration has been run:

- Event creation adds `check_in_code` to the request only. The storage adapter must
  persist its salted verifier (`check_in_code_hash`), rather than plaintext, on
  the existing event record. `CheckInEvent` is an internal transfer object, not a
  DynamoDB key or table design. SQL's existing optional `Events.password` field is
  left untouched; no old value is automatically trusted, renamed, or converted.
- Public event responses replace registration fields with `attendance_count` and
  caller-specific `checked_in`. Compute these from existing attendance or maintain
  an accurate count in your adapter; never treat old signup counts as attendance.
- Attendance continues to represent the member/event relationship. A successful
  self check-in creates that record once and returns its timestamp. No separate
  registrations table is needed. Existing attendance rows retain their meaning.
- Existing events without a configured verifier remain readable; code-based
  check-in is blocked until an officer explicitly configures a code through a
  future administrative path. No default code or bypass is assigned to old events.
- Existing capacity/signup attributes, if any exist outside this scaffold, are
  ignored by the new workflow and are not deleted or converted into attendance.
- Inactivation now only changes active status and preserves historical records.
  `removed_registrations` is removed from its API response.

`backend/check_in.py` contains the backend validation and persistence interface.
The default adapter returns `501` because database access patterns and Cognito
validation remain Yifei's implementation. Fake-adapter tests verify duplicate
handling and identity binding; deployed concurrency guarantees still depend on
an atomic adapter implementation. No PostgreSQL, DynamoDB, or cloud data was read,
written, or deleted during this change.

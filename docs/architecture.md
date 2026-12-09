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
    Backend -->|JWT signature verification with pool keys| Cognito
    Backend -->|Persistence interface TODO| DB
    Backend -.->|Notification handoff TODO| Lambda
    Lambda -.->|Publish notification TODO| SNS
    SNS -.->|Configured subscriptions| Member
    Gateway --> Logs
    Backend --> Logs
    Lambda --> Logs
```

Yueye's local branch now includes networking, security groups, ECS task/service,
IAM, Security, API Gateway, and CloudWatch configuration. These resources are
not deployed; coordinate with the team before adding duplicate ECS resources.
The authentication arrow represents validation
against Cognito's issuer/key material, not a requirement to call Cognito on every
request. Backend JWT validation and a strongly consistent member lookup are
implemented using `member_id = Cognito sub`. The database owner supplies member
records; the ECS service in `terraform/ecs.tf` attaches to the internal ALB
target group and requires an existing backend ECR image before deployment.
See [security integration](security-integration.md).

The dashed notification path is a proposed responsibility split for the required
Lambda/SNS services. Its trigger, delivery/retry mechanism, and subscriptions remain
`TODO(yifei)`; no DynamoDB stream, index, table layout, IAM policy, or network
topology is prescribed here. S3 asset delivery and CloudWatch configuration also
await the infrastructure implementation. The separate ECR build/push workflow
belongs to Maoz and lives in `.github/workflows/main.yml`.

## Walkthrough: officer-recorded attendance

1. An officer creates an event with a name and `starts_at`. No event code is used.
2. In Officer tools, select an event. The UI loads all pages of active chapter
   members (`GET /members`) and recorded attendance
   (`GET /events/{event_id}/attendance`). Account identity references are excluded
   from the roster. Existing attendance stays checked and disabled.
3. Select the members who attended and submit `{member_ids: [...]}` to
   `POST /events/{event_id}/attendance`. Each batch contains 1-100 IDs.
4. The backend must authenticate the officer and validate the event and selected
   members against current server data. The browser roster is not authorization.
   Authentication and persistence remain explicit `TODO(yifei)` boundaries.
5. Successful recording adds selected attendees. It preserves existing records
   and their timestamps on retries, does not remove unselected attendance, and
   does not award points. The persistence implementation must enforce these
   guarantees; browser-memory behavior is not evidence of AWS concurrency safety.
6. Members see **Attended** and the attendance count in Events. The existing
   `checked_in` response boolean denotes officer-recorded attendance for the caller.
   Ordinary members cannot read the full attendance roster or record attendance.
7. Officers award points separately. Event awards remain limited to one point
   total per member/event; independent positive integer awards are also allowed.

Semester rankings use award date in `America/New_York`: winter August 20-December
15 and spring January 6-April 30, inclusive. Inactive members retain history and
rankings but are excluded from new attendance selection.

Capacity, join/leave, FIFO waitlisting, promotion, and notification integration
remain student-owned work. Registration and attendance are distinct; this change
implements only the officer attendance UI and API contract.

## Local development and implementation boundaries

The Vite browser mock needs only Node.js. Its state lasts until a browser refresh.
The HTTP adapter sends bearer credentials to the configured API base URL. Docker
Compose runs FastAPI on host port 8000 and disposable DynamoDB Local on host port
8001; the backend endpoint is `http://dynamodb-local:8000`. Compose creates no
tables, and no backend AWS client is implemented yet.

`backend/api.py` contains HTTP interfaces and explicit persistence stubs. Cognito
remains in `backend/auth.py` and `frontend/src/auth.ts`. Missing credentials return
`401`; unfinished auth or persistence returns `501`. Terraform, table design,
concurrency, and cloud integrations are not supplied by the attendance UI.

## Legacy removal and data preservation

The inactive SQL models (including the separate Users model), local SQL password
authentication, routes, services, Alembic files, and inactive Next.js app/configs
have been removed. The code/hash validation module and member self-check-in route
have also been removed. The active application uses member interfaces linked to
Cognito; this does not prescribe a DynamoDB item layout.

This removes repository source only. No migration, database access, cloud update,
or data deletion was performed. Previously recorded attendance and award history
must be preserved by the future persistence adapter. Existing code/hash attributes,
if any exist outside the scaffold, are no longer needed by the HTTP contract; no
script deletes or converts them. Learning notes and historical AI usage entries
are retained as history rather than current implementation instructions.

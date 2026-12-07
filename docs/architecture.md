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

## Walkthrough: requesting a place at a full event

1. An active member signs in through the frontend's authentication interface.
   Once Yifei connects Cognito, that interface supplies an access token. Today,
   demo mode uses fictional local sessions and does not contact AWS.
2. The UI shows a disabled **Event full** button when capacity is reached. If a
   member's view is stale and another member takes the last place, clicking
   **Join event** still sends `POST /events/{event_id}/join` with the bearer token
   and no request body. The backend must enforce capacity independently of the UI.
3. API Gateway forwards the request to the FastAPI container. Yifei supplies the
   infrastructure integration and any Gateway throttling.
4. The backend authentication boundary validates the token and resolves the
   member's active status. Missing/invalid authentication yields `401`; inactive
   membership yields `403`. The current Cognito stub returns `501` for supplied
   tokens until that boundary is implemented.
5. Yifei's persistence implementation checks the event and existing signup using
   the chosen DynamoDB access patterns. Missing events yield `404`; duplicate
   registration yields `409`. Capacity decisions and signup writes
   must be concurrency-safe; the scaffold does not choose keys or transaction items.
6. Because the event is full, the implementation returns `409` with
   `{"error":{"code":"EVENT_FULL","message":"This event is full"}}` and does
   not create a registration.
7. The frontend displays the error. The member can refresh the event list to see
   current counts. The same capacity rule is exercised by the browser-memory mock,
   independently of the AWS design.
8. Later, a registered member leaves, or an officer inactivates a registered
   member. The persistence implementation removes the signup and frees a place.
   Another active member must explicitly join to take it. Inactivation also removes
   the inactive member's other signups, while preserving attendance and point history.
9. CloudWatch receives service logs/metrics once configured. Record outcomes and
   correlation information without bearer tokens or unnecessary member data.

Attendance and awards remain separate officer actions. Recording attendance never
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

# Event Point Tracker architecture

The app is scoped to the RFC demo and retains the planned AWS stack in us-east-1.
The working browser demo and backend HTTP scaffold do not establish that the
cloud deployment or integrations are complete.

## AWS stack and integration boundaries

| Service | Role retained for the demo | Current implementation boundary |
| --- | --- | --- |
| ECS on Fargate | Run the FastAPI backend container | Merged task/service, internal ALB, VPC Link, and networking configuration exist; deployment remains unverified. |
| ECR | Store the image built and pushed by GitHub Actions | Repository definition and teammate-owned push workflow exist. Maoz must verify its Dockerfile path: the file is at backend/Dockerfile, while the current push workflow builds from the root without selecting it. |
| API Gateway | Public API entry point and Cognito authorizer integration | Frontend uses a configurable API base URL and bearer tokens. Gateway deployment/routing belongs to Yueye. |
| CloudFront | Serve frontend assets over HTTPS | Vite creates static frontend/dist assets; distribution and private-origin integration remain unfinished. |
| Cognito | Member/officer sign-in, JWTs, and identity/role resolution | Backend access-token verification and database member lookup are merged unchanged. Frontend login remains unfinished. |
| CloudWatch | Logs plus dashboard/alarms for the cloud demo | Public /health remains available. Dashboard/alarms and security review belong to Yueye. |
| SNS | Demo email notifications, including waitlist promotion | Subscription setup, recipient selection, and publishing are unfinished integration work. |
| S3 | Host frontend assets; retain an integration path for proposed event archives | Static build output is available. Buckets, CloudFront access, and archive export integration remain student-owned. |
| DynamoDB | Persist members, events, registrations, and attendance | Existing table definitions and Yifei's business handlers are preserved; live integration remains unverified. |
| Lambda | Notification processing and any agreed event-lifecycle orchestration | Function code, trigger/retry integration, and IAM remain student-owned. |

One shared backend service handles all events. Creating an event uses POST /events
and writes an event item; it does not create a container for that event.

SNS email endpoints must confirm their subscriptions before receiving messages.
The team needs confirmed demo subscriptions and an agreed recipient strategy;
a browser success message does not prove delivery.
See the [AWS subscription documentation](https://docs.aws.amazon.com/sns/latest/dg/sns-email-notifications.html).

The current source remains compatible with a frontend -> API Gateway -> FastAPI
request path. The gateway validates JWTs, and backend authentication reads current
database role and active status. The imported gateway still needs the three
registration routes and removal of the three obsolete member lookup/award routes.
The imported task policy and ECS table environment also need owner updates.

## RFC demo flow

1. Sign in as an officer and members through Cognito.
2. Create an event with capacity 2.
3. Three members join; the first two are registered and the third is waitlisted.
4. The officer records attendance; each member/event attendance counts as one point.
5. A registered member leaves; the oldest waitlisted member is promoted and emailed.
6. Show the member's total points and event history, then the all-time leaderboard.
7. Show persisted DynamoDB items and the CloudWatch dashboard.

Frontend login, promotion email, and the cloud evidence in step 7 still require
real integration. Backend join/leave handlers contain capacity and FIFO logic,
which has not been verified against deployed AWS here.
The mock currently previews event creation, attendance/points/history/rankings,
and the RFC summary's add/inactivate member controls. Capacity is represented in
the event contract; the mock does not implement signup capacity enforcement.
The frontend mock does not yet preview join/leave or waitlist behavior.

## Application scope

The frontend has Events, Point history, Leaderboard, and officer-only tools.
Event responses contain event ID, name, start time, and capacity. Attendance totals,
caller attendance badges, an Overview dashboard, semester ranking filters, manual
point awards, and detailed officer member lookup have been removed.

Attendance is recorded by an officer selecting active members. Existing attendance
remains recorded, keeps its timestamp on retries, and counts once toward points.
Member history identifies the event and recording time. Inactivation preserves
earned points and historical attendance.

Each member item stores `total_points`, incremented in the transaction that records
attendance. History reads attendance through `member-first` and includes
`event_name`. Rankings are all-time, ordered by points descending, then name and
member ID. Events require capacity and store `registered_count`. Registration
responses report `registered`, `waitlist`, or null status and an optional position;
leave responses include `promoted_member_id`. The sparse `waitlist-index` uses
`event_id` plus `waitlisted_at`; promotion follows FIFO ordering. Members use
`member_id = identity_reference = Cognito sub`, with role and active stored in
DynamoDB. Officers select attendees from all active members.

## Local development and deployment artifacts

The React/Vite frontend produces static assets for S3/CloudFront. Its HTTP adapter
uses VITE_API_BASE_URL and bearer credentials from the auth interface. Browser mock
state resets on refresh and is distinct from AWS data.

Docker Compose runs FastAPI on host port 8000 and disposable DynamoDB Local on
host port 8001. It supplies dummy credentials plus AWS_REGION/AWS_DEFAULT_REGION
and DYNAMODB_ENDPOINT_URL. It creates no tables. Backend table selection/client
wiring remains student work; the current student-written client initialization
must be connected to the intended local or AWS environment before database use.

The Dockerfile stays non-root with UID 10001 and includes backend dependencies.
Terraform, GitHub OIDC/ECR workflows, authentication files, and required cloud
integration boundaries are preserved. No new database helper module, AWS resources,
cloud writes, or migrations were introduced.

Unused empty legacy folders were removed from the local checkout. Learning notes
and the historical AI usage log remain; generated dependency/cache directories
were excluded from empty-folder cleanup.

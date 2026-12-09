# Event Point Tracker architecture

The project uses one FastAPI backend service for all events in `us-east-1`.
The repository contains application code and Terraform configuration; these files
are not evidence that AWS resources are deployed or that live integrations work.
Deployment status has not been verified in this review.

## AWS stack and current implementation

| Service | Role in the system | Current implementation and remaining work |
| --- | --- | --- |
| ECS on Fargate | Run the shared FastAPI backend in private subnets. | `terraform/ecs.tf` defines the cluster, task, service, separate execution/application roles, and all four table-name environment variables. The default service has one Linux/x86 task with 0.25 vCPU and 512 MiB memory. Startup and deployment remain unverified in AWS. |
| ECR | Store the backend image built by GitHub Actions. | `terraform/setup.tf` defines the repository. The image workflow selects `backend/Dockerfile`, builds with repository-root context, and pushes a full 40-character commit-SHA tag matching the ECS input requirement. Successful image upload remains separate from ECS deployment. |
| API Gateway | Provide the public HTTPS API entry point, JWT authorization, throttling, and access logs. | `terraform/api_gateway.tf` defines explicit method/path routes through a VPC Link, including join, leave, and registration status. Obsolete award/member-lookup routes are removed. `/health` is public; business routes require JWT authorization. |
| Internal Application Load Balancer | Connect the VPC Link to healthy ECS tasks. | `terraform/alb.tf` defines an internal ALB, listener, IP target group, security rules, and VPC Link. The ALB checks `/health` and receives traffic from the VPC Link security group. |
| CloudFront | Serve the frontend over HTTPS from a private S3 origin. | `terraform/frontend.tf` defines the distribution, Origin Access Control, default certificate, HTTPS redirects, `index.html` root object, and managed caching policy. Deployment and browser access remain unverified. |
| Cognito | Authenticate accounts and issue access tokens. | `terraform/security.tf` defines the pool, public app client, hosted UI domain, and `Member`/`Officer` groups. Backend token verification and database member lookup are implemented. Frontend sign-in, callback, refresh, sign-out, and verified profile integration remain unfinished. |
| CloudWatch | Collect API/backend logs and expose API/ECS metrics. | `terraform/metrics.tf` and `ecs.tf` define log groups, a dashboard, and an API Gateway 5xx alarm. The alarm has no notification action. Unhealthy-target/ECS and Lambda-failure alarms are not implemented. |
| SNS | Deliver chapter-wide event announcements. | `terraform/notifications.tf` defines a standard announcement topic and one test email subscription. Subscription confirmation is unverified. No application or Lambda publisher is connected yet. |
| S3 | Store the built frontend files as CloudFront's origin. | `terraform/frontend.tf` defines the bucket and a read-only bucket policy restricted to the CloudFront distribution. New-bucket public-access defaults are retained; OAC signs origin requests. Uploading `frontend/dist` is a separate deployment step. |
| DynamoDB | Store members, events, registrations, and attendance. | `terraform/dynamodb.tf` defines four pay-per-request tables and their indexes. Backend business handlers use the configured table names. IAM covers their current read/write/query operations; live database integration remains unverified. |
| Lambda | Process database changes and send notifications asynchronously. | The target design uses DynamoDB Streams to trigger notification processing. Streams, functions, event-source mappings, Lambda IAM, retry handling, and duplicate-notification handling are not implemented. |

## Request and hosting paths

The browser loads static files through CloudFront from S3. API requests travel
from the browser to API Gateway, through the VPC Link and internal ALB, and then
to the shared FastAPI service. Creating an event writes an event item; it does not
create a container for that event.

`terraform/network.tf` defines a VPC, two private subnets, one public NAT subnet,
and a shared NAT gateway. The NAT supports outbound internet access for image
pulls, logs, and Cognito signing-key retrieval. A DynamoDB gateway endpoint gives
the private subnets a separate path to DynamoDB. The single NAT is not resilient
to an availability-zone outage.

API Gateway validates the JWT issuer and audience. The backend additionally
validates the access token and loads the member's current database role and active
status. Officers require both the lowercase database role `officer` and Cognito
membership in the capitalized `Officer` group. Member identity comes from the
verified Cognito sub; member records use that value as both `member_id` and
`identity_reference`.

The gateway's explicit routes match the current FastAPI route set. It does not
have a catch-all proxy route. ECS receives `AWS_REGION`, the Cognito pool/client
IDs, CORS origins, timezone, and Members/Events/Attendance/Registrations table
names. Its task role has business database permissions in addition to the member
lookup permission. New SDK operations or routes still require corresponding
permission or gateway review.

## Attendance, points, and registration

Officers select attendees from all active members, regardless of registration.
The backend validates selected members before starting attendance writes. Each
member/event attendance and the member's one-point `total_points` increment are
written in the same transaction. Existing attendance is retained on retries.
There are no manual award endpoints or semester leaderboard filters.

History includes `event_name` and queries Attendance's `member-first` GSI, with
`member_id` as the partition key and `recorded_at` as the sort key. The query uses
descending order. Identical timestamps do not have a guaranteed event-ID
ordering. Leaderboard totals are all-time and sort by points descending, then
display name, then member ID. Inactivation retains past attendance and points.

Events require capacity and store `registered_count`. Registration responses
contain `event_id`, `member_id`, `status` (`registered`, `waitlist`, or null), and
an optional/null position. Leave responses include `promoted_member_id`.

The restored earlier registration implementation attempts to reserve a seat and
write the registration together. When the event is full, it writes a waitlist
item separately. Registrations use `event_id` and `member_id` as their base-table
keys. The sparse `waitlist-index` uses `event_id` and `waitlisted_at`; promotion
queries the earliest indexed waiter and removes `waitlisted_at` when promoting.

**FIFO promotion remains incomplete under concurrent requests.** Leaving frees
the seat before a separate promotion transaction runs, allowing a new join to
claim it first. The eventually consistent waitlist index can also temporarily
omit a recent waiter. These are known limitations of the restored implementation;
capacity checks alone do not guarantee reliable FIFO promotion.
`send_promotion_email` currently prints a placeholder message and sends no email.

## Target notification flow

The planned announcement path is:

`New event -> Events stream -> Lambda -> SNS announcement topic -> confirmed email subscriptions`

The planned promotion path is:

`Registration changes from waitlist to registered -> Registrations stream -> Lambda -> promoted member's email`

These stream/Lambda paths are not implemented. Promotion delivery still needs an
agreed mechanism, such as recipient-filtered SNS subscriptions or SES, and a way
to resolve the recipient's email. The `member_emails` input is declared but is not
currently used. Event announcements and individual promotion messages have
different recipient requirements.

SNS email subscriptions must be confirmed before receiving messages. Lambda
stream processing can retry records, so the notification implementation must
account for duplicate delivery and failures. See the
[SNS email guide](https://docs.aws.amazon.com/sns/latest/dg/sns-email-notifications.html)
and [Lambda/DynamoDB guide](https://docs.aws.amazon.com/lambda/latest/dg/with-ddb.html).

## Demo goal and current frontend scope

The intended complete demo is:

1. Sign in as an officer and members through Cognito.
2. Create an event with capacity 2.
3. Have three members join: two registered and one waitlisted.
4. Record attendance; each unique attendance earns one point.
5. Have a registered member leave; promote and email the oldest waiter.
6. View member points, event history, and the all-time leaderboard.
7. Show persisted DynamoDB items and the CloudWatch dashboard.

The React/Vite frontend currently has Events, Point history, Leaderboard, and
officer tools for event creation, attendance, and member management. Mock mode
previews those features with browser-memory data. Neither the frontend mock nor
the HTTP adapter currently exposes join/leave/registration controls. Real Cognito
login and verified member-profile integration remain unfinished.

The full demo still requires frontend integration, notification implementation,
reliable FIFO promotion, deployment, and live verification. Mock behavior and
passing local checks do not establish that those integrations are complete.

## Development, build, and deployment artifacts

- `frontend/dist` is the Vite production build uploaded to S3. Mock mode and
  `VITE_API_BASE_URL` are frontend build configuration. The deployed CloudFront
  URL must be included in the agreed Cognito callback/logout and CORS settings
  before real sign-in/API integration is tested.
- `terraform/setup.tf` exposes `frontend_bucket_name`, `cloudfront_domain_name`
  (a full HTTPS URL), and `cloudfront_id`, alongside the ECR repository output.
  Terraform does not build or upload the frontend files.
- `.github/workflows/main.yml` builds and pushes backend images only on pushes to
  `main`, using GitHub OIDC. Pushing `yifei/main-work` does not trigger that image
  workflow. The workflow does not deploy ECS or upload the frontend.
- `backend_image_tag` requires the full SHA of an image that already exists in
  ECR. Actual deployment also needs the team-approved AWS account, remote state,
  Cognito inputs, frontend origins, and OIDC configuration.
- Docker Compose serves FastAPI on host port 8000 and disposable DynamoDB Local
  on host port 8001. It supplies dummy local credentials and region/endpoint
  settings, but creates no tables. Backend clients already read region, endpoint,
  and table names through `Settings`; local table setup and authentication inputs
  are still required.
- The backend image and ECS container run as UID/GID 10001. Dockerfile, ECS, and
  ALB health checks use `/health`.

The latest local review recorded passing Terraform formatting/validation and
four mocked Terraform tests. The frontend's 16 tests and production build passed
in an earlier check. The last backend/seed run had 68 passes and 12 failures:
nine registration cases use tests written for the later version-based
implementation, and three auth/configuration expectations remain unresolved.
No live AWS deployment or end-to-end hosting/notification test was performed in
these reviews.

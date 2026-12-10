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
| Cognito | Authenticate accounts and issue access tokens. | `terraform/security.tf` defines the pool, public app client, hosted UI domain, and `Member`/`Officer` groups. Backend verification and member lookup are implemented. Amplify connects frontend sign-in, callback/session restoration, token retrieval/refresh, and sign-out. Deployment, public configuration values, and live login verification remain required. |
| CloudWatch | Collect API/backend logs and expose API/ECS metrics. | `terraform/metrics.tf` and `ecs.tf` define log groups, a dashboard, and an API Gateway 5xx alarm. `cloudwatch.tf` adds unhealthy ALB target and announcement Lambda error alarms. These alarms have no notification actions. |
| SNS | Deliver announcements and member-specific promotion emails. | `terraform/notifications.tf` defines announcement and promotions topics, with per-member email subscriptions and promotion filter policies. The backend subscribes new members and publishes promotions; the announcement Lambda publishes new events. Subscription confirmation and delivery remain unverified. |
| S3 | Store the built frontend files as CloudFront's origin. | `terraform/frontend.tf` defines the bucket, all four public access block settings, and a read-only bucket policy restricted to the CloudFront distribution. OAC signs origin requests. Uploading `frontend/dist` is a separate deployment step. |
| DynamoDB | Store members, events, registrations, and attendance. | `terraform/dynamodb.tf` defines four pay-per-request tables and their indexes. Backend business handlers use the configured table names. IAM covers their current read/write/query operations; live database integration remains unverified. |
| Lambda | Send new-event announcements asynchronously. | The Events table emits `NEW_IMAGE` stream records. `terraform/lambda.tf` packages `lambda/announce_event.py` and defines its function, logs, and INSERT-filtered event-source mapping with batch size 1 and three retries. Duplicate prevention and a failure destination are not implemented. |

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
rare simultaneous requests can make waitlist order imperfect. Database conditions
still prevent overbooking and duplicate attendance points, but capacity checks
alone do not guarantee reliable FIFO promotion. The frontend mock uses browser
insertion order for demonstration and does not reproduce these distributed races.

## Notification flow and failure handling

The implemented announcement path is:

`New event -> Events stream -> Lambda -> SNS announcement topic -> confirmed email subscriptions`

Only INSERT records trigger the function; changes to an event's registered count
do not announce it again. The Lambda uses `EVENT_UPDATES_TOPIC_ARN` and limits
the SNS subject to 99 characters.

The implemented promotion path is:

`Leave request -> database promotion -> backend SNS promotions topic -> filtered subscription -> promoted member's email`

The backend publishes a string `member_id` message attribute. Each promotion
subscription has a filter policy for that member's ID, so other members do not
receive that promotion email. The `member_emails` Terraform map creates both
announcement and filtered promotion subscriptions; member creation also attempts
to subscribe the supplied email to both topics. No Registrations stream or
promotion Lambda is implemented.

**Known email limitations:** failed SNS subscription calls are logged after the
member is saved and have no application retry or reconciliation. Promotion
publishes also have no application retry. A publish failure propagates to the
API error handler, which logs the exception type and returns 500, even though
the registration changes have already committed. Retrying Leave can then return
404. Logs record API failures, not proof of email delivery.

Announcement failures have a different retry boundary: Lambda retries failed
stream records up to three times. Batch size 1 avoids replaying unrelated records
from a larger failed batch, but delivery can still repeat. After retry exhaustion
there is no failure destination or application recovery process. This is separate
from any transient retries performed internally by the AWS SDK or SNS.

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
officer tools for event creation, attendance, and member management. Both the HTTP
adapter and browser-memory mock expose registration status, Join, and Leave.
The Events page displays registered status or waitlist position and reloads status
after join/leave attempts. A leave response with `promoted_member_id` also refreshes
that event's data. Manual Refresh reloads registration status for visible events.
Mock mode performs no email delivery. Real login uses Amplify; the header uses
the token email or subject because there is no current-member profile endpoint.

The full demo still requires configuration, reliable FIFO promotion, notification
failure recovery, deployment, and live verification. Mock behavior and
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
  are still required. All four table-name settings default to `None`, so startup
  requires explicit `MEMBERS_TABLE_NAME`, `EVENTS_TABLE_NAME`,
  `ATTENDANCE_TABLE_NAME`, and `REGISTRATIONS_TABLE_NAME` environment values.
- The backend image and ECS container run as UID/GID 10001. Dockerfile, ECS, and
  ALB health checks use `/health`.

See `docs/AI_USAGE.md` for the latest local check results. Before these changes,
the backend had 59 passing tests and 16 failures involving registration assumptions,
missing email fixtures, SDK client mocks, and obsolete 501 expectations. The
requested frontend and infrastructure changes do not rewrite those backend tests.
No live AWS deployment or end-to-end hosting/notification test was performed.

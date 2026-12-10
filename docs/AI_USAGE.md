# AI usage log

## Yifei Tian

Ai was used by Yifei Tian to make the Frontend of the application as well as the pydantic basemodels.
DynamoDB structure including Partition key, sort key, GSI's and other fields were made by Yifei.
Claude in the browser helped with the coding of the api routes after Yifei thought throught through the access patterns as well as reviewing the Ai generated Python code.
Parts relating to dynamo such as the table names and fields were made by Yifei.
AI also fixed merging and conflicting issues between commits by different members
Codex reviewed the registration routes for DynamoDB errors, waitlist concurrency, and test coverage.
Codex fixed registration attribute aliases and join/leave timing races and added mocked regression tests.
Codex reviewed PR #1 for backend merge conflicts, API contract differences, infrastructure settings, and estimated AWS costs.
Codex merged the security branch, preserved Yifei's API design, ran backend and Terraform checks, and separated contribution disclosures.

### Yifei's changes without AI implementation

Yifei updated the API Gateway routes, app-task DynamoDB permissions, and ECS table-name environment variables.
Yifei fixed the image build's Dockerfile path and changed image tags to full commit SHAs.
Yifei changed the attendance history index to recorded_at, requested descending results, and validated selected members before attendance writes.
Codex reviewed these changes afterward; backend/seed tests had 77 passes and 3 failures, frontend tests/build passed, and Terraform checks passed.
Codex reviewed the history and attendance fixes; Terraform checks passed and backend/seed tests remained at 77 passes and 3 existing failures; no live database test was run.
Yifei restored the earlier join/leave implementation that uses the waitlist index and a separate promotion step.
Codex checked its routes, schemas, tables, and permissions; backend/seed tests had 68 passes and 12 failures, and Terraform validation and four mocked tests passed. No registration code was changed.

Yifei wrote the frontend S3 bucket, CloudFront OAC/distribution, managed cache-policy lookup, distribution-scoped read-only bucket policy, and hosting outputs in setup.tf.
Codex explained the configuration, linked provider/AWS documentation, and reviewed successive drafts without writing infrastructure code.
Codex verified the bucket name, HTTPS URL, and distribution ID outputs; Terraform validation passes, and no AWS deployment was run.
Yifei added an SNS event-announcement topic and a test email subscription.
Codex formatted the Terraform files, validated the configuration, and prepared the current work for a branch push; previously reported backend test failures remain unresolved.

Codex compared architecture.md with the current branch and identified stale hosting, workflow, gateway/IAM/environment, SNS, and registration-status descriptions.
Codex updated architecture.md to document current resources, request paths, notification plans, deployment boundaries, and the restored registration implementation's known limitations.
Yifei added per-member announcement and filtered promotion subscriptions, plus SNS topic ARN outputs.
Codex reviewed SNS recipient filtering and publisher requirements; validation and notifications.tf formatting passed, setup.tf needs formatting, and no messages were sent.

Codex explained DynamoDB stream images, Lambda handlers/roles, SNS filtering, event-source mappings, and notification verification without writing implementation code.

Yifei added backend SNS subscription/promotion calls, required member email input, and ECS SNS permissions/environment variables.
Codex reviewed the changes and found Terraform syntax, missing Settings, member-email persistence/caller, and synchronous notification failure issues; backend/seed tests had 64 passes and 16 failures. No implementation code was changed.

Codex fixed the one-character SNS IAM syntax typo and aligned SNS topic Settings, helper references, and example environment variable names with ECS.

Yifei stored member emails, caught SNS service errors during member creation, and removed the duplicate promotion helper.
Codex added the required email field to frontend forms/types/mock data and API-only seed requests, documented email inputs, and added seed preflight coverage.
Checks passed for 16 frontend tests/build, 9 seed tests, Terraform validation, and 4 mocked Terraform tests; backend tests had 59 passes and 16 existing failures. No emails were sent.

### Claude-assisted event announcements

Claude helped Yifei with announcement syntax and implementation, including handling multiple DynamoDB stream records in one Lambda invocation.
Yifei added the Events stream and Lambda packaging, role, log group, function, and event-source mapping.
Codex reviewed the implementation using mocked SNS calls and found an environment-name mismatch, oversized-subject handling, and batch retry/duplicate-delivery gaps.
Codex initialized the archive provider with the AWS backend disabled; the provider lockfile was updated, Terraform validation and four mocked tests passed, and no emails or deployments were performed.

### Claude-assisted frontend login

Claude helped Yifei implement Amplify login helpers in frontend/src/lib/auth.ts.
Codex reviewed the helpers and found disconnected app wiring, Next.js environment variables in the Vite app, and a Cognito scope mismatch.
Frontend build and 16 existing tests passed; no live Cognito login was tested and no authentication code was changed.
At Yifei's request, Codex completed the frontend Amplify wiring, Vite configuration, session restoration, access-token retrieval, sign-out, and matching OAuth scopes.
Codex added mocked frontend auth checks and setup documentation; backend authorization, registration logic, and infrastructure were unchanged.
All 25 frontend tests and production builds in mock and real modes passed; backend/seed checks had 68 passes and 16 existing failures. No live Cognito login, AWS deployment, or email delivery was performed.
Codex checked existing local configuration and queried matching Cognito pool metadata; Yifei confirmed Cognito has not been deployed, so real sign-in remains pending deployment and public configuration values.
Codex audited the 13-item demo checklist and listed all 16 remaining backend test failures; 59 backend tests passed, Terraform validation passed, and five Terraform files still needed formatting. No implementation or infrastructure changes were made during this audit.

Codex changed the Terraform backend bucket to itcc-tfstate-yit59 at Yifei's request; no backend initialization, state migration, or deployment was performed.

### Authorized demo configuration and registration UI

At Yifei's request, Codex removed table-name defaults, aligned frontend localhost setup, added the S3 public access block, enabled ECR force deletion, and set the announcement batch size to one.
Codex added registration HTTP/mock methods and event-page Join, Leave, waitlist position, status refresh, and promotion-triggered event refresh, plus frontend coverage.
Codex updated architecture and setup documentation, distinguishing unretried subscription/promotion failures from Lambda stream retries.
Terraform recursive formatting and validation, 28 frontend tests, the frontend build, and Settings environment checks passed. The optional in-app browser preview timed out; no live registration or email test was performed.
Backend route logic and auth.py were unchanged; IAM resources were checked unchanged apart from formatting. No apply, push, or deployment was run.

### Authorized AWS demo deployment

Yifei authorized deployment to his AWS account and removal of a confirmed stale Terraform state lock.
Codex prepared ignored demo inputs, created ECR, and built/pushed the backend image using the root Dockerfile after diagnosing the missing backend/Dockerfile path. The temporary Dockerfile copy was removed.
Codex verified and applied a full plan with 81 creations and no changes/deletions, then applied only Yifei's pre-approved callback/CORS updates and ECS task-definition replacement.
Codex built the real-mode frontend using ignored production configuration, uploaded it to S3, and completed a CloudFront invalidation.
ECS reached steady state; the ALB target was healthy, API health returned ok, frontend HTTP and CORS checks passed, and the browser reached Cognito's sign-in form using code flow with S256 PKCE.
No Git push, GitHub setting changes, Cognito user creation, authenticated business-route test, or email delivery test was performed.

### Local main integration

Yifei requested merging the demo work into local main. Codex prepared the implementation commit, fetched remote refs, and verified that deployment inputs, production environment values, state, and plans remained ignored.
Frontend tests/build and Terraform formatting/validation passed; backend/seed checks had 68 passes and the same 16 known failures. The existing image workflow still references the missing backend/Dockerfile; no workflow edits or remote push were performed.

## Yueye — security, API Gateway, and metrics

Yueye's branch records AI assistance with Cognito configuration, backend JWT validation, and DynamoDB member lookup.
AI also helped with API Gateway, CloudWatch monitoring, the private ALB/VPC network, ECS Fargate configuration, and IAM policies.
The branch includes AI-assisted authentication tests, mocked Terraform tests, integration documentation, and Terraform formatting fixes.
These entries describe the security branch's disclosed assistance; no AWS deployment was performed during this merge.

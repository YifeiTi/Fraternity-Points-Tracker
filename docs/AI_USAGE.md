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

## Yueye — security, API Gateway, and metrics

Yueye's branch records AI assistance with Cognito configuration, backend JWT validation, and DynamoDB member lookup.
AI also helped with API Gateway, CloudWatch monitoring, the private ALB/VPC network, ECS Fargate configuration, and IAM policies.
The branch includes AI-assisted authentication tests, mocked Terraform tests, integration documentation, and Terraform formatting fixes.
These entries describe the security branch's disclosed assistance; no AWS deployment was performed during this merge.

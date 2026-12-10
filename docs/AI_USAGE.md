# AI usage log

## Yifei Tian

AI was used by Yifei Tian to make the frontend of the application as well as the Pydantic base models.
The DynamoDB structure, including partition keys, sort keys, GSIs, and other fields, was designed by Yifei.
Parts relating to DynamoDB such as the table names and fields were made by Yifei.
AI also fixed merge conflicts between commits by different members.
Codex reviewed the registration routes for DynamoDB errors, waitlist concurrency, and test coverage.
Codex fixed registration attribute aliases and join/leave timing races and added mocked regression tests.
Codex reviewed PR #1 for backend merge conflicts, API contract differences, infrastructure settings, and estimated AWS costs.
Codex merged the security branch, preserved Yifei's API design, ran backend and Terraform checks, and separated contribution disclosures.

### Claude (claude.ai chat)

Yifei used Claude as a tutor and pair programmer throughout the project. Claude explained the concepts Yifei asked about (DynamoDB keys, GSIs, sparse indexes, conditional writes, and transactions; IAM roles and least privilege; Cognito, JWT verification, and PKCE; API Gateway, VPC Link, and ALB networking; CloudFront and OAC; SNS filtering; and Lambda with DynamoDB Streams), and Yifei learned from the examples Claude gave before applying them to the project.
Working from Yifei's access patterns and table design, Claude drafted the backend route implementations in api.py. Yifei reviewed every route, simplified and reorganized the code, fixed bugs across several review rounds, and chose to keep this design over a later, more complex AI rewrite because he could explain and defend it.
For the Terraform (DynamoDB tables and GSIs, the app task-role IAM policy, CloudFront/S3, and SNS), Yifei learned from examples Claude gave, adapted them to the project, and fixed the errors that came up with Claude's review. Claude also supplied the API Gateway route list, ECS environment variables, image workflow fixes, the S3 bucket policy, and CloudWatch alarms.
At Yifei's request, Claude wrote lambda.tf and lambda/announce_event.py, the backend SNS subscribe and promotion-publish helpers, and frontend/src/lib/auth.ts. Yifei integrated and debugged them, rewrote their comments in his own words, and fixed the Lambda's environment variable name.
Claude wrote the demo setup commands and runbook; Yifei ran the setup.

### Claude in Chrome

At Yifei's direction, Claude in Chrome inspected the AWS account (IAM, S3, ECR) and the GitHub repository variables. After Yifei reviewed and approved the exact JSON, it created the IAM role fraternity-tracker-github-actions. It made no GitHub changes, and Yifei handled all logins.

### Yifei

Designed the data model: DynamoDB access patterns, table keys, GSIs (including the sparse waitlist index and the history index), and the member-to-Cognito mapping.
Made the project's key design decisions: one point per attendance, a FIFO waitlist with automatic promotion, officer-recorded attendance with walk-ins allowed, SNS for both announcements and per-member promotions, and deploying from his own AWS account.
Evaluated and pushed back on AI suggestions, including separate users and members tables, LSI versus GSI, index costs, and the version-number registration rewrite, choosing designs he could explain.
Learned the infrastructure from examples Claude gave, adapted them to the project, and debugged issues across the backend, Terraform, Docker, and PowerShell.
Created the demo Cognito users and officer record, and prepared the demo.

### Codex: frontend, demo configuration, and deployment

At Yifei's request, Codex connected the Amplify login helpers to the app (Vite configuration, session restoration, access-token retrieval, sign-out, and OAuth scopes).
Codex added registration HTTP/mock methods and event-page Join, Leave, waitlist position, status refresh, and promotion-triggered event refresh, plus frontend coverage.
At Yifei's request, Codex removed table-name defaults, aligned frontend localhost setup, added the S3 public access block, enabled ECR force deletion, and set the announcement batch size to one. It also updated architecture and setup documentation.
Yifei chose the AWS account, state bucket, and callback/CORS settings, and set the pre-approved plan limits. With his authorization, Codex built and pushed the backend image, ran the Terraform plans and applies, and uploaded the frontend.

### Local main integration

Yifei requested merging the demo work into local main. Codex prepared the implementation commit, fetched remote refs, and verified that deployment inputs, production environment values, state, and plans remained ignored.
Frontend tests/build and Terraform formatting/validation passed; backend/seed checks had 68 passes and the same 16 known failures.

## Yueye — security, API Gateway, and metrics

Yueye's branch records AI assistance with Cognito configuration, backend JWT validation, and DynamoDB member lookup.
AI also helped with API Gateway, CloudWatch monitoring, the private ALB/VPC network, ECS Fargate configuration, and IAM policies.
The branch includes AI-assisted authentication tests, mocked Terraform tests, integration documentation, and Terraform formatting fixes.
These entries describe the security branch's disclosed assistance; no AWS deployment was performed during this merge.
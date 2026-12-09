# Security, API Gateway, and metrics integration

This branch adds the Cognito pool/client/groups, a private HTTP API, backend JWT
verification, and CloudWatch API/ECS views. It does not deploy resources.

## Interfaces to confirm with teammates

- **ECS/network:** Set `api_private_integration_uri` to the existing ALB/NLB
  listener ARN or Cloud Map service ARN and `api_vpc_link_id` to the existing
  VPC link. They must be in the same AWS account/region as the HTTP API. Keep
  ECS tasks private; only the chosen listener/service should reach them. The
  network owner sets security groups and task IAM. Do not grant browser users
  direct AWS credentials or DynamoDB access.
- **ECS:** Set `ecs_cluster_name` and `ecs_service_name` for the dashboard.
  Pass `AWS_REGION`, `COGNITO_USER_POOL_ID`, and
  `COGNITO_APP_CLIENT_ID` to the backend task as environment values.
- **Database:** Implement a lookup by Cognito's immutable `sub`. Set
  `app.state.member_resolver` to a callable that returns
  `Principal(member_id, role, active)` or `None`. The chapter record owns
  role and active status. An officer record also requires Cognito `Officer`
  group membership. Create users and add groups through an administrator; the
  public client cannot create accounts. `POST /members` should save the `sub`
  as `identity_reference` after verifying that account exists.
  The current `members` table has `member_id` as its partition key, but does
  not define an identity lookup. Confirm whether `member_id = sub` is the
  intended contract or whether the database owner will provide a separate lookup.
  This branch assumes neither and does not add an index, scan, or new table.
- **Frontend:** The active UI lacks a backend `/me` or profile route and a
  confirmed Cognito login flow, callback origin/domain, and account provisioning
  process. `frontend/src/auth.ts` remains a deliberate fail-closed stub.
  Decide these interfaces before wiring it; do not infer `member_id` from
  Cognito `sub` or show a role from unverified browser data.
- **CORS:** Set `frontend_origins` to exact deployed frontend origins. Keep
  backend `CORS_ORIGINS` aligned. No wildcard with bearer auth.

The backend accepts only Cognito access tokens signed by the configured pool,
with the configured issuer, `token_use=access`, and matching `client_id`.
The HTTP API JWT authorizer also checks issuer and client audience. Because
API Gateway can accept an ID token with the same audience, backend validation
is mandatory and rejects it. Membership and inactive checks remain backend
responsibilities. A missing resolver returns 501; unknown accounts return 403.

The gateway now exposes the officer attendance routes in the latest API contract:
`GET /members`, `GET /events/{event_id}/attendance`, and
`POST /events/{event_id}/attendance`. It does not expose the removed
`POST /events/{event_id}/check-in` route. All protected routes require a valid
JWT; the backend enforces officer role and active membership. Attendance remains
separate from point awards. The registrations/waitlist table has no corresponding
HTTP endpoints yet, so no speculative gateway routes are added.

Gateway access logs contain request ID, route key, status, latency, and
integration status only. They omit request/response bodies, query strings,
authorization headers, event codes, and tokens. The 5xx alarm has no SNS action;
add a notification destination only after ownership and subscriptions are agreed.

## Existing integration blockers

- The previous `default_tags` syntax and shell assignment issues have been
  fixed upstream. The existing S3 backend now uses `use_filelock`, but the
  supported argument is `use_lockfile`. The backend owner should correct it
  before real backend initialization. Backend-disabled validation does not check
  this integration. See [Terraform S3 backend](https://developer.hashicorp.com/terraform/language/backend/s3).
- PR workflow expects `AWS_ROLE_TO_ASSUME`; main image workflow expects
  `AWS_ROLE_ARN`. Confirm one repository variable or set both deliberately.
- Main image workflow writes an unkeyed value to `GITHUB_OUTPUT` and builds
  from repository root without
  `-f backend/Dockerfile`. Its owner should correct these before deployment.
- The existing Terraform S3 backend bucket/key and ECR repo need confirmation
  against the shared AWS account. This branch does not change them.

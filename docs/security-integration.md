# Security, API Gateway, and metrics integration

This branch adds the Cognito pool/client/groups, a private HTTP API, backend JWT
verification, and CloudWatch API/ECS views. It does not deploy resources.

## Interfaces to confirm with teammates

- **Network:** This branch now defines the project VPC, two private subnets,
  internal ALB, IP target group, VPC link, and task security group. It also
  defines one public subnet and a shared NAT gateway for outbound HTTPS
  (ECR, CloudWatch, and Cognito JWKS), plus a DynamoDB gateway endpoint.
  Default CIDR is configurable `10.42.0.0/16`; confirm no overlapping planned
  network before deployment. The shared NAT is for the course environment;
  it does not provide independent egress per availability zone. ALB/NAT/EIP
  incur charges when deployed; nothing is deployed by this branch.
- **ECS service:** Use `aws_subnet.backend[*].id`,
  `aws_security_group.ecs_task.id`, `assign_public_ip = false`, and attach
  `aws_lb_target_group.backend.arn` to the service's `load_balancer` block.
  The container name must match the task definition and the container port
  must equal `backend_container_port` (8000 by default). Depend on
  `aws_lb_listener.backend` before creating the service. ECS manages task IP
  registration; do not pin task IPs. Preserve these standalone security-group
  rules; do not mix them with inline ingress/egress rules on the same groups.
  The ECS owner still supplies the image, task/service definitions, and IAM.
- **ECS:** Set `ecs_cluster_name` and `ecs_service_name` for the dashboard.
  Pass `AWS_REGION`, `COGNITO_USER_POOL_ID`, and
  `COGNITO_APP_CLIENT_ID`, and `MEMBERS_TABLE_NAME` to the backend task as
  environment values. Leave `DYNAMODB_ENDPOINT_URL` unset on AWS.
  Attach the `member_lookup_iam_policy` output to the ECS **task role**;
  authentication only needs `GetItem` on the existing members table.
- **Database:** Yueye confirmed the rule `member_id = Cognito sub` on
  2026-12-08. Authentication now performs a strongly consistent `GetItem`
  using that key. The chapter record owns
  role and active status. An officer record also requires Cognito `Officer`
  group membership. Create users and add groups through an administrator; the
  public client cannot create accounts. Yifei's `POST /members` implementation
  must save the verified account's `sub` as both `member_id` and
  `identity_reference`, plus `display_name`, `role` (`member` or
  `officer`), and a real boolean `active`. Do not generate a different member
  ID or grant officer status from the member creation request. Bootstrap the
  first officer through a trusted administrator (both database role and Cognito
  Officer group). No users or member records are created automatically.
  Existing records with different IDs need a reviewed mapping/migration;
  this code never rewrites them. Missing records get 403; malformed records
  fail closed with a safe 500. No member cache delays inactivation.
  The optional `app.state.member_resolver` hook remains for explicit adapters/tests.
- **Frontend:** The active UI lacks a backend `/me` or profile route and a
  implemented login callback. Terraform now provides a classic Cognito hosted UI
  domain and public OAuth code client (compatible with AWS provider v5).
  Set `cognito_domain_prefix`, `cognito_callback_urls`, and
  `cognito_logout_urls`; the example uses local frontend URLs only.
  Frontend sign-in must use S256 PKCE and validate OAuth state; send the access
  token to the API, never the ID token. `frontend/src/auth.ts` remains a
  deliberate fail-closed stub until a verified member-profile route and the
  frontend callback are wired. Do not show roles from unverified browser data.
- **CORS:** Set `frontend_origins` to exact deployed frontend origins. Keep
  backend `CORS_ORIGINS` aligned. No wildcard with bearer auth.

The backend accepts only Cognito access tokens signed by the configured pool,
with the configured issuer, `token_use=access`, and matching `client_id`.
The HTTP API JWT authorizer also checks issuer and client audience. Because
API Gateway can accept an ID token with the same audience, backend validation
is mandatory and rejects it. Membership and inactive checks remain backend
responsibilities. Missing table configuration returns 501; unknown accounts
return 403. SDK failures return the existing safe 500 response; no AWS error
messages, credentials, tokens, or member payloads are logged.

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

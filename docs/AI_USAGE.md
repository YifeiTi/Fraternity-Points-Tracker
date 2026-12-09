# AI usage log

This log records AI-generated or AI-edited project files for the RFC's AI Usage
section. Entries describe assistance, not student-authored implementation.

| Date | Task | Files or areas generated | Scope and review status |
| --- | --- | --- | --- |
| 2026-12-03 | 1 — API contract draft | `docs/API.md` | Generated a DRAFT endpoint table, proposed shared response/auth semantics, review questions, and `TODO(yifei)` implementation boundaries. Awaiting Yifei's approval; no implementation generated. |
| 2026-12-03 | Required AI usage tracking | `docs/AI_USAGE.md` | Created this disclosure log for the Task 1 changes. |
| 2026-12-04 | 1 — API review revisions | `docs/API.md`, `docs/AI_USAGE.md` | Incorporated Yifei's FIFO, registration, attendance, point-limit, leaderboard, and officer-access decisions; documented remaining proposals and questions. Contract remains DRAFT; Tasks 2–7 remain paused. |
| 2026-12-04 | 1 — Inactivation and semester clarification | `docs/API.md`, `docs/AI_USAGE.md` | Recorded approved signup removal with FIFO promotion on inactivation and award-date attribution for semester points. Semester boundaries and overall contract approval remain pending. |
| 2026-12-04 | 1 — Semester dates | `docs/API.md`, `docs/AI_USAGE.md` | Recorded Yifei's annual winter (August 20–December 15) and spring (January 6–April 30) ranges, inclusive dates, and treatment of awards outside semesters; proposed America/New_York for boundary times. Contract remains DRAFT. |

## Approved scaffolding work

| Date | Task | Files or areas generated | Scope and validation |
| --- | --- | --- | --- |
| 2026-12-04 | 2 — Backend | `backend/main.py`, `backend/__init__.py`, `backend/api.py`, `backend/auth.py`, `backend/errors.py`, `backend/settings.py`, `backend/schemas.py`, dependency files, `.env.example`, `pytest.ini`, `backend/tests/test_api.py`; payload details in `docs/API.md` | Added approved HTTP models, health, safe errors, environment settings, role guards, and explicit authentication/persistence stubs. Legacy SQL code is retained but not imported. Tests use dependency overrides; no AWS calls or moto needed. |

No DynamoDB schema, Cognito JWT validation, IAM, or Terraform files were generated
or modified. New work is authorized by Yifei's approval to continue.

| Date | Task | Files or areas generated | Scope and validation |
| --- | --- | --- | --- |
| 2026-12-04 | 3 — Containers | `backend/Dockerfile`, `.dockerignore`, `docker-compose.yml` | Multi-stage pinned Python image, UID/GID 10001 runtime, allowlisted image source, and disposable DynamoDB Local with local-only dummy credentials. Compose configuration checked; container execution requires the stopped Docker Desktop engine. |
| 2026-12-04 | 4 — Frontend | `frontend/src/`, `frontend/index.html`, `frontend/vite.config.ts`, `frontend/tsconfig.json`, `frontend/package.json`, `frontend/package-lock.json`, `frontend/.env.example` | Switched the active build to React/Vite; generated login, overview, event signup, points/history, leaderboard, and officer forms, a single auth stub, typed HTTP adapter, and in-memory demo. Build and 17 tests pass. Browser-checked login, dashboard, waitlisting, inactivation/promotion, and semester leaderboard. Existing Next.js source remains inactive. |
| 2026-12-04 | 5 — Seed script | `scripts/seed.py`, `scripts/test_seed.py`, `scripts/.env.example` | Generated API-only fake-data seeding with redacted dry run, explicit apply, environment-supplied test accounts, preflight, member-authenticated joins, and officer attendance/awards. Fake-client tests verify sequencing and no writes against unfinished stubs. No live data was seeded. |
| 2026-12-04 | 6 — PR CI | `.github/workflows/pr.yml` | Generated pull_request-only backend/seed tests, frontend checks, Terraform fmt/validate, and same-repository OIDC plan using the repo role variable. Missing student Terraform is explicitly reported/skipped; fork/Dependabot PRs cannot obtain the AWS role. No IAM/Terraform files or ECR workflow created. Cloud execution awaits student configuration. |
| 2026-12-04 | 7 — Hygiene and documentation | `README.md`, `frontend/README.md`, `.gitignore`, `frontend/.gitignore`, `docs/architecture.md`, `docs/AI_USAGE.md`; local origin examples in `backend/.env.example` and `docker-compose.yml` | Wrote PowerShell setup/testing/seed/CI instructions, ownership boundaries, target architecture and numbered waitlist walkthrough; ignored generated files/state/secrets while allowing env examples. Included both localhost and loopback Vite origins. Recorded completed checks and unavailable Docker/AWS validation. |

Final scaffold validation: 33 backend tests, 4 seed tests, 17 frontend tests, Vite
production build, Docker Compose configuration, and actionlint passed. Browser
inspection covered the member dashboard, full-event waitlisting, officer
inactivation with promotion, and semester leaderboard. Docker build/runtime and
AWS/Terraform integration were not executed: Docker Desktop's Linux engine is
stopped and student-owned infrastructure/auth/persistence are not implemented.

## 2026-12-07 — Remove waitlist functionality

At Yifei's request, removed waitlist state, response fields, promotion behavior,
UI controls/counts, and seed expectations from `backend/api.py`,
`backend/schemas.py`, `frontend/src/types.ts`, `frontend/src/api/mock.ts`,
`frontend/src/App.tsx`, `frontend/src/styles.css`, and `scripts/seed.py`.
Updated related tests in `frontend/src/api/mock.test.ts` and `scripts/test_seed.py`,
and the current contract/setup/walkthrough in `docs/API.md`, `README.md`, and
`docs/architecture.md`. Full events now reject joins with `409 EVENT_FULL` in the
mock and contract; backend persistence remains a TODO. Open places require an
explicit new join. Earlier entries above describe historical work, not the current
feature set. No auth, points, infrastructure, or unrelated features were changed.
Validation: 37 backend/seed tests and 17 frontend tests passed, along with the Vite
production build and seed dry run. Regression tests cover full-event rejection,
explicit joining after a place opens, and history retention after inactivation.

## 2026-12-07 — Correct workflow to event-code self check-in

Yifei clarified that event codes record attendance immediately for the logged-in
member, with no RSVP or officer confirmation, and explicitly removed capacity
limits. Updated areas:

- `backend/api.py`, `backend/schemas.py`: replaced join/leave/officer attendance
  with member-only `POST /events/{event_id}/check-in`; added private code input,
  removed capacity/registration fields, and revised inactivation to retain history.
- `backend/check_in.py`: generated server-side code hashing/verification and an
  event/attendance storage interface. The interface requires atomic duplicate
  rejection without replacing prior attendance. Its default database adapter
  remains a `TODO(yifei)` stub; no database keys or tables are designed here.
- `backend/tests/test_api.py`, `backend/tests/test_check_in.py`: updated endpoint
  coverage and added fake-adapter checks for caller identity, wrong/missing codes,
  legacy events, code-free responses, duplicate timestamp preservation, concurrent
  duplicate attempts, and removed routes.
- `frontend/src/types.ts`, `frontend/src/api/http.ts`, `frontend/src/api/mock.ts`,
  their related test files, `frontend/src/App.tsx`, and `frontend/src/styles.css`:
  generated code-entry/self check-in UI, officer code setup, attendance counts,
  revised history-preserving inactivation, and mock/adapter behavior.
- `scripts/seed.py`, `scripts/test_seed.py`: seed via member-authenticated code
  check-in with randomly generated codes held in memory; no officer attendance call.
- `backend/Dockerfile`, `.dockerignore`: included the new validation module in the
  existing image allowlist.
- `docs/API.md`, `docs/architecture.md`, `README.md`, `docs/AI_USAGE.md`: documented
  the corrected workflow, API models, additive event verifier, unchanged database
  architecture, legacy data handling, and integration limitations.

No existing data, SQL models, migrations, DynamoDB keys, Terraform, IAM, or Cognito
validation were changed. No registrations table or data migration was introduced.
Validation: 49 backend/seed tests, 20 frontend tests, Vite production build, seed
dry run, and Compose config. Browser checks verified wrong-code rejection,
successful immediate attendance, and officer event creation. Real database
concurrency still requires Yifei's atomic adapter implementation.

## 2026-12-07 — Security, gateway, and metrics branch

AI-assisted implementation added `terraform/security.tf`, `api_gateway.tf`,
`metrics.tf`, backend Cognito access-token verification, authentication tests,
and `docs/security-integration.md`. These are proposed student-reviewed changes,
not deployed infrastructure. The database member resolver, frontend login flow,
private ECS/VPC integration inputs, shared AWS account, and existing Terraform
configuration still require team decisions. No AWS apply or data mutation was run.
## 2026-12-07 — Terraform directory setup

At Yifei's request, created an empty local `terraform/` directory for student-written
infrastructure. No Terraform configuration, IAM, table design, or placeholder files
were generated. Empty directories are not tracked by Git; the directory will become
part of the repository when student-authored files are added and committed.

## 2026-12-07 — Remove legacy code and use officer attendance selection

At Yifei's request, removed inactive implementations and replaced event passwords
with an officer checklist of active members. Files generated or changed:

- Removed `backend/models.py`, `backend/basemodels.py`, `backend/config/database.py`,
  `backend/routes/{attendance,events,members,users}.py`,
  `backend/services/{hashing,points}.py`, `alembic.ini`, and all tracked files under
  `alembic/`: removed unused SQL models (including Users), local password auth,
  routes/services, and migration tooling. No database migration was executed.
- Removed all tracked files under `frontend/app/`, `frontend/lib/api.ts`,
  `frontend/next.config.ts`, `frontend/postcss.config.mjs`,
  `frontend/eslint.config.mjs`, and the five starter SVGs under `frontend/public/`:
  removed the inactive Next.js implementation, configs, and unused starter assets.
- Removed `backend/check_in.py` and `backend/tests/test_check_in.py`: removed the
  superseded event-code validation path and its tests.
- `backend/api.py`, `backend/schemas.py`: generated officer-only active-member and
  attendance listing/recording interfaces; event creation no longer accepts a code.
  All new persistence remains explicit `TODO(yifei)` stubs returning `501`.
- `backend/main.py`, `backend/Dockerfile`, `.dockerignore`: updated the application
  description and image allowlist for the removed code; runtime UID remains 10001.
- `frontend/src/AttendancePanel.tsx`, `frontend/src/App.tsx`,
  `frontend/src/styles.css`: generated event selection and active-member attendance
  checkboxes, preserving recorded attendance and keeping points separate; removed
  event-code forms and replaced member self-check-in with read-only attendance.
- `frontend/src/types.ts`, `frontend/src/api/http.ts`, `frontend/src/api/mock.ts`:
  generated roster/batch attendance interfaces, HTTP calls, and browser-only demo
  behavior with active-member validation and preserved attendance on retries.
- `frontend/vite.config.ts`: removed the workaround for the deleted Next.js config.
- `backend/tests/test_api.py`, `frontend/src/api/{http,mock}.test.ts`: updated unit
  coverage for request validation, officer-only routes, roster pagination,
  idempotent demo attendance, history preservation, and removal of event codes.
- `scripts/seed.py`, `scripts/test_seed.py`: generated officer-authenticated batch
  attendance calls instead of member event-code submissions; seed stays API-only.
- `README.md`, `frontend/README.md`, `docs/API.md`, `docs/architecture.md`,
  `docs/AI_USAGE.md`: documented the current workflow, removed-file scope,
  verification, and remaining integration boundaries.

Validation: 43 backend/seed tests, 23 frontend tests, the Vite production build,
seed dry run, and Compose configuration validation passed. Interactive browser
verification was attempted but blocked: the in-app browser timed out reaching the
local server, and Computer Use was not approved for Edge. No live seed or AWS run
was performed. Existing Cognito/auth stubs, DynamoDB design, Terraform, IAM,
teammate-owned workflows, and waitlist/concurrency implementation were untouched.
Historical notes and earlier AI usage entries remain as history.

## 2026-12-08 — Yueye security branch synchronized with main

Merged upstream main `b222d46`, preserving Yifei's DynamoDB definitions, officer
attendance workflow, legacy removals, and prior AI disclosures. Updated Yueye's
API Gateway routes to add active-member listing and attendance GET/POST and remove
member event-code check-in. The gateway's 15 method/path pairs match FastAPI's
OpenAPI contract. Added real signed-token tests for officer attendance access,
inactive/unknown members, missing Officer group, and rejection before member lookup.
The database lookup remains an explicit teammate interface; no table mapping is
assumed and no database resources or CI/CD files are changed by this adaptation.

Validation: 57 backend/seed tests passed; Terraform init with backend disabled
and whole-module validate passed. Yueye's three Terraform files pass fmt checks;
the repository-wide fmt check reports upstream main.tf, setup.tf, dynamodb.tf,
and variables.tf. The S3 backend argument typo and existing CI integration issues
are documented for the infrastructure owner. No AWS deployment or remote-state
access was performed. Under Node 22.23.5, all 23 frontend tests, TypeScript
checking, and the Vite production build passed.

## 2026-12-08 — Yueye ALB, Cognito, and member lookup

At Yueye's request, implemented the private ALB/VPC Link and supporting network
in `terraform/alb.tf` and `network.tf`, replacing the previous external listener
and VPC link inputs. This includes a VPC, two private subnets, one public NAT
subnet, one shared NAT gateway, a DynamoDB gateway endpoint, and scoped inbound
security-group rules. All AWS IDs are resource references. No live resources
were queried or created. The ECS owner still implements their task/service,
attaches the IP target group, and supplies task/execution roles and image.

Extended `security.tf` with a classic hosted UI domain, public OAuth code client,
explicit revocation, and callback/logout URL inputs. Added example local inputs
and an output GetItem policy for the ECS task role. Frontend callback/PKCE/session
integration and a member-profile endpoint are not implemented here.

Yueye approved `member_id = Cognito sub`. Added a built-in strongly consistent
DynamoDB lookup in `backend/auth.py`, with `MEMBERS_TABLE_NAME` configuration
and a pinned boto3 dependency. Only existing valid chapter records are trusted;
there is no scan, auto-provisioning, data rewrite, or new members table. Updated
API/architecture/integration documentation and added SDK Stubber tests for reads,
inactivation, missing/malformed records, and safe database failure responses.

Validation: 65 backend/seed tests passed. Terraform backend-disabled initialization
and whole-module validate passed. Mocked Terraform plans verify private ingress,
current API routes, OAuth settings, and rejection of invalid callback/port inputs.
Modified Terraform files pass fmt checks. Real deployment, user provisioning,
frontend login, and ECS connectivity remain untested in AWS. Existing workflow
and S3 backend issues are documented; no remote push or apply was performed.

## 2026-12-08 — Prepare ECS Fargate configuration

At Yueye's request, checked upstream main again (still `b222d46`, no ECS
definitions) and added `terraform/ecs.tf` on the local security branch. It defines
the cluster, private Fargate task/service, separate execution/application roles,
scoped ECR/log permissions, the existing member GetItem policy, backend log
group, ALB attachment, health checks, and failed-deployment rollback. Trust
policies use the deployment's account and region, not hardcoded identities.
Runtime image version is a required full Git SHA referring to an already pushed
image in the existing ECR repository; Terraform does not build images.

Updated metrics to reference the actual ECS service, input examples, integration
notes, and architecture documentation. No group-owned workflows, backend business
routes, or main/setup Terraform files were changed. This extends earlier entries
that reserved ECS for a teammate; coordinate before they create another service.

Validation: whole-module Terraform validate and four mocked plan tests passed,
including service/target-group/port alignment, private Fargate networking,
deployment rollback, and rejection of unpinned image tags. All modified Terraform
files pass fmt checks. No AWS resource lookup, real plan, apply, push, or deployment
was performed. Image existence and actual ECS startup remain unverified; the
existing image workflow and S3 backend issues still need the team's fixes.

## 2026-12-08 — PR Terraform formatting failure

Read the first PR run's job logs: backend and frontend jobs passed, while
`terraform fmt -check -recursive` failed on main.tf, setup.tf, dynamodb.tf, and
variables.tf. Formatted those four files only; a whitespace-ignoring diff
confirmed there were no resource/configuration changes. Local full-directory fmt,
validate, and all four mocked plan tests passed. No workflow, AWS configuration,
state, or infrastructure was changed by this fix.

## Yifei Tian — backend and frontend work

Ai was used by Yifei Tian to make the Frontend of the application as well as the pydantic basemodels.
DynamoDB structure including Partition key, sort key, GSI's and other fields were made by Yifei.
Claude in the browser helped with the coding of the api routes after Yifei thought throught through the access patterns as well as reviewing the Ai generated Python code.
Parts relating to dynamo such as the table names and fields were made by Yifei.
AI also fixed merging and conflicting issues between commits by different members
Codex reviewed the registration routes for DynamoDB errors, waitlist concurrency, and test coverage.
Codex fixed registration attribute aliases and join/leave timing races and added mocked regression tests.
Codex reviewed PR #1 for backend merge conflicts, API contract differences, infrastructure settings, and estimated AWS costs.

Codex merged the security branch into yifei/main-work, preserved both configurations and logs, and retained Yifei's API design.
Codex preserved imported IAM, API Gateway, and ECS files and the existing image workflow under the ownership rules.
Codex ran backend tests (72 passed, 3 failed) and Terraform formatting/validation (passed); existing tests were unchanged.

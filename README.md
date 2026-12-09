# Event Point Tracker

A fraternity chapter points and attendance tracker for the CS 1660/2060 cloud
computing final project. Members view events, attendance points, history, and
leaderboards. Officers create events, select active members to record attendance,
and manage chapter membership. Each recorded event attendance counts as one point.
Event passwords are no longer used.

The target stack is React/Vite, FastAPI on ECS Fargate, DynamoDB, Cognito, S3, API
Gateway, Lambda, SNS, and CloudWatch, with Terraform and AWS region `us-east-1`.
The [approved API](docs/API.md), [architecture and request walkthrough](docs/architecture.md),
and [AI usage log](docs/AI_USAGE.md) describe the contract and ownership boundaries.

## What works now

- A standalone browser demo with member/officer sign-in, officer-recorded attendance,
  points/history, an all-time leaderboard, and officer forms.
- FastAPI `/health`, request/response models, validation, consistent errors, and
  role guards and Cognito access-token validation. Business persistence remains
  unfinished; authentication now reads the members
  table by Cognito sub.
- A non-root backend image, DynamoDB Local Compose configuration, API-only seed
  script, and CI workflows.

**The real API does not yet store data.** Protected routes validate Cognito access
tokens when configured and return `401` for invalid credentials. Missing Cognito
configuration or members-table configuration returns `501`; business routes also remain
`501` until persistence is wired. Yueye's Security, API Gateway, and Metrics
integration and teammate inputs are documented in
[security-integration.md](docs/security-integration.md).

## Run the frontend demo

Prerequisites: Node.js 22.12+ and npm. These are PowerShell commands, run from the
repository root; `npm.cmd` avoids PowerShell script execution-policy issues.

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run dev
```

Open [the local app](http://127.0.0.1:5173). Demo mode is enabled by default; no
backend, AWS credentials, or password is needed. Choose Jordan or Casey for a
member view, or Alex for officer tools. All records are fictional and held in the
current browser tab. Signing out preserves demo data; refreshing the browser
resets it.

As Alex, open **Officer tools**, choose an event under **Record attendance**, select
Jordan and Casey, and submit. Previously recorded attendees stay checked and cannot
be removed by this form. Sign out and enter as Jordan to see the event in Point history.
Recording attendance immediately gives each attendee one point for that event.
Repeated recording counts only once. The demo starts everyone at zero points;
there is no manual point-giving form or independent award.
Participation is shown in Point history. Events show the event name, date, and
capacity; optional attendance totals and caller attendance badges have been removed.
The leaderboard displays member IDs for officer forms. Demo identities are not
Cognito identities and must not be used as real tokens.

```powershell
npm.cmd test
npm.cmd run build
```

The Vite build goes to ignored `frontend/dist/`. Edit `frontend/src/` for the app.
The inactive Next.js implementation and starter assets have been removed.

## Run backend and DynamoDB Local with Docker

Start Docker Desktop with its Linux engine enabled. In a new PowerShell terminal
at the repository root:

```powershell
docker compose config --quiet
docker compose up --build
```

In another terminal:

```powershell
Invoke-RestMethod http://localhost:8000/health
docker compose exec backend id -u
```

Health returns `{"status":"ok"}`. The user ID must be `10001`, not root. API docs
are at [Swagger UI](http://localhost:8000/docs). DynamoDB Local is exposed only on
loopback at `http://localhost:8001`; inside Compose its endpoint is
`http://dynamodb-local:8000`.

```powershell
docker compose down
```

DynamoDB Local is in-memory: stopping it loses local data. Compose supplies dummy
`localonly` AWS credentials and never inherits real host keys. It creates no
DynamoDB tables. The image allowlists active Python files and excludes `.env`,
credentials, tests, and frontend dependencies.

## Run and test Python without Docker

Prerequisite: Python 3.12. Run these from the repository root. Activation is not
required, which avoids PowerShell activation-policy issues.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
$env:CORS_ORIGINS = '["http://localhost:5173","http://127.0.0.1:5173"]'
$env:AWS_REGION = 'us-east-1'
$env:AWS_DEFAULT_REGION = 'us-east-1'
$env:DYNAMODB_ENDPOINT_URL = 'http://localhost:8001'
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

In another terminal at the repository root:

```powershell
.\.venv\Scripts\python.exe -m pytest backend/tests scripts/test_seed.py -q
```

The tests need neither AWS nor DynamoDB. HTTP scaffold tests mock client creation
and override authentication only within tests; seed tests use a fake HTTP client.
Health checks process readiness only, not database or
Cognito connectivity.

## Environment and integration points

Example configuration is in `backend/.env.example`, `frontend/.env.example`, and
`scripts/.env.example`. Backend and seed code read process environment variables
only; they do not automatically load `.env` files. Vite supports its normal env
files, but never put secrets in `VITE_` values: they are visible in the browser.
Keep real `.env` files and tokens out of Git.

| Setting | Used by | Purpose |
| --- | --- | --- |
| `CORS_ORIGINS` | Backend | JSON array of allowed frontend origins; default empty |
| `AWS_REGION` | Backend integration | Supply `us-east-1`; no region is hardcoded in application code |
| `AWS_DEFAULT_REGION` | Boto3 | Supply `us-east-1` for the current student-written client initialization |
| `DYNAMODB_ENDPOINT_URL` | Backend integration | Local endpoint; leave unset for AWS after adding the client |
| `COGNITO_USER_POOL_ID`, `COGNITO_APP_CLIENT_ID` | Backend integration | Outputs from Yueye's Cognito Terraform configuration |
| `VITE_USE_MOCK_API` | Frontend | `true`/unset for demo, `false` for the HTTP adapter |
| `VITE_API_BASE_URL` | Frontend | API base URL, such as `http://localhost:8000` |
| `API_BASE_URL` | Seed | API base URL; defaults to localhost port 8000 |

To switch the frontend after the real integration is ready, run from `frontend/`:

```powershell
$env:VITE_USE_MOCK_API = 'false'
$env:VITE_API_BASE_URL = 'http://localhost:8000'
npm.cmd run dev
```

Restart Vite after changing environment values. Until Cognito is wired, real-mode
sign-in intentionally shows an integration message rather than accepting credentials.

Yifei's implementation points:

1. `backend/auth.py`: Cognito JWT validation is implemented. Supply
   `MEMBERS_TABLE_NAME` to enable the built-in strongly consistent member lookup.
   The agreed key is `member_id = Cognito sub`; the database owner must store
   lowercase `role` and boolean `active` attributes. No records are auto-created.
2. `backend/api.py`: replace `TODO(yifei)` stubs with calls to your persistence
   layer. Choose DynamoDB keys, GSIs, access patterns, transactions, and cursor
   encoding yourself. Add active-member listing, attendance listing, and recording
   selected active members. Preserve original attendance timestamps on retries,
   and count each distinct member/event attendance as exactly one point. HTTP
   models now match the demo contract: event information with capacity, caller
   attendance history, and all-time rankings. Business persistence remains stubbed.
3. `backend/settings.py`: add table configuration after choosing the data model.
4. `frontend/src/auth.ts`: connect sign-in, sign-out, session, and token refresh
   behind the single `AuthProvider` interface. The HTTP adapter already sends the
   token and approved JSON payloads.
5. `terraform/`: DynamoDB table definitions are now present. Yueye's security,
   gateway, and metrics resources now include a VPC, internal ALB, VPC link, and
   private subnets. ECS Fargate task/service and IAM definitions are now in
   `ecs.tf`; supply the tag of an existing backend image before deploying. See
   [integration details](docs/security-integration.md) and
   [example inputs](terraform/integration.tfvars.example).

## Seed through the API

Preview the fake-data operations without contacting anything:

```powershell
.\.venv\Scripts\python.exe scripts/seed.py
```

After implementing auth/persistence, prepare three existing **test** Cognito
accounts and an existing officer account linked to your chapter. Supply
`SEED_OFFICER_TOKEN`, `SEED_IDENTITY_1` through `SEED_IDENTITY_3`, and each
corresponding `SEED_MEMBER_1_TOKEN` through `SEED_MEMBER_3_TOKEN` in the environment.
Use the exact identity reference expected by your authentication mapping.

For example, PowerShell can prompt without placing token text in command history:

```powershell
$env:API_BASE_URL = 'http://localhost:8000'
$env:SEED_OFFICER_TOKEN = Read-Host 'Officer test access token' -MaskInput
$env:SEED_IDENTITY_1 = Read-Host 'First test account identity reference'
$env:SEED_MEMBER_1_TOKEN = Read-Host 'First test member access token' -MaskInput
$env:SEED_IDENTITY_2 = Read-Host 'Second test account identity reference'
$env:SEED_MEMBER_2_TOKEN = Read-Host 'Second test member access token' -MaskInput
$env:SEED_IDENTITY_3 = Read-Host 'Third test account identity reference'
$env:SEED_MEMBER_3_TOKEN = Read-Host 'Third test member access token' -MaskInput
.\.venv\Scripts\python.exe scripts/seed.py --apply
```

`-MaskInput` requires PowerShell 7.1+. Tokens are never printed or written by the
script. The seed creates fictional chapter records linked to those test accounts;
it does not create Cognito accounts. Member tokens verify the identity mapping.
The officer token records the first two members' attendance, which must give each
one point. Member tokens then verify their totals increased by one and the third
member's total is unchanged. No manual points requests are made.

The script stops on failures and does not retry non-idempotent writes. Earlier
writes may remain after an error. Use a fresh test environment or inspect existing
records before rerunning. Backend stubs produce a clear `501` error during
preflight, before any writes. No live seed run was performed during scaffolding.

## Pull request CI

`.github/workflows/pr.yml` triggers only on `pull_request` and runs Python tests,
frontend tests/build, and Terraform checks once a root `terraform/*.tf` or
`*.tf.json` configuration exists. It explicitly reports missing Terraform instead
of claiming a meaningful plan on an empty directory.

| Repository variable | Purpose |
| --- | --- |
| `AWS_ROLE_TO_ASSUME` | ARN of Yifei's existing GitHub OIDC role; required for cloud plans |
| `AWS_REGION` | Defaults to `us-east-1` |
| `TERRAFORM_VERSION` | Defaults to `1.16.0`; set to your course-approved version if needed |

Terraform checks run `fmt -check -recursive`, initialize with `-backend=false`,
and run `validate`. The separate plan job authenticates through GitHub OIDC,
initializes the real backend, and runs `plan`. Yifei must configure the OIDC role,
trust relationship, required permissions, backend, provider settings, and Terraform
inputs. No role/policy is generated here and no long-lived AWS keys are used.

Fork and Dependabot PRs run tests/local validation but skip the AWS-authenticated
plan. Same-repository plans fail with an actionable message if the role variable
is missing. This PR workflow does not apply Terraform or deploy the app. The
separate teammate-owned `.github/workflows/main.yml` builds/pushes to ECR; Maoz
must verify that it selects `backend/Dockerfile` when building from the root.

Once your Terraform exists, these local PowerShell commands match CI:

```powershell
terraform -chdir=terraform fmt -check -recursive
terraform -chdir=terraform init -backend=false -input=false
terraform -chdir=terraform validate
# After configuring your own AWS session and remote state backend:
terraform -chdir=terraform init -input=false
terraform -chdir=terraform plan -input=false
```

See the official [AWS credentials action](https://github.com/aws-actions/configure-aws-credentials)
and [Terraform validation documentation](https://developer.hashicorp.com/terraform/cli/commands/validate)
for the integrations used by CI.

## Repository layout

```text
backend/
  main.py, api.py        Active FastAPI app and route stubs
  schemas.py            JSON request/response models
  auth.py, errors.py     Auth boundary, role guards, error handling
  settings.py           Environment configuration
  tests/                Database-independent endpoint tests
  Dockerfile            Multi-stage non-root runtime
  requirements*.txt     Pinned direct Python dependencies
frontend/
  src/                  Active React UI, auth interface, HTTP adapter, mock, tests
  vite.config.ts        Active Vite build configuration
scripts/                API-only seed and fake-client tests
.github/workflows/      Pull-request checks and teammate-owned ECR workflow
docs/                   API, architecture, and AI usage disclosure
notes/                  Existing learning notes
terraform/              Student-authored AWS definitions
docker-compose.yml      Backend and disposable DynamoDB Local
```

The inactive SQL models, routes, local password authentication, services, and
Alembic configuration/migrations have been removed. No database migration or data
deletion was executed. The application has a member interface and no separate
application users model; Cognito validation belongs to Yueye's security work,
while the database owner supplies chapter-member mapping.

## Verification status

See [AI_USAGE.md](docs/AI_USAGE.md) for checks performed. Unit tests cover officer
attendance authorization, input validation, active-member selection in the mock,
retries without duplicate counts, preserved timestamps/history, points, and ranking.
The production Vite build checks the active TypeScript app.

Real Cognito, DynamoDB, capacity/waitlisting, and AWS end-to-end verification remain
student-owned implementation work. Docker image runtime verification also requires
a running Docker Desktop Linux engine. No cloud resources or existing database
records were changed by the legacy cleanup and officer attendance work.

## RFC demo scope and AWS stack

The app keeps Events, Point history, Leaderboard, and officer-only event creation,
attendance, and add/inactivate member controls. The Overview dashboard, event
attendance statistics/badges, semester rankings, manual point awards, and detailed
officer member lookup have been removed.

The full RFC demo still requires Cognito login, an event with capacity 2, three
member joins with FIFO waitlisting, leaving with promotion and email, persisted
DynamoDB records, and a CloudWatch dashboard. Registration, capacity enforcement,
promotion/email, real authentication, and cloud deployment are unfinished; the
browser demo alone does not satisfy those steps.

The planned stack remains ECS/Fargate, ECR, API Gateway, CloudFront, Cognito,
CloudWatch, SNS, S3, DynamoDB, and Lambda. Docker/Compose, the static Vite build,
bearer-token HTTP adapter, auth boundaries, Terraform, and teammate-owned workflows
remain available. See [architecture.md](docs/architecture.md) for each service's
role and integration status. The existing one-backend-service topology is unchanged;
per-event tasks require a separate confirmed architecture decision.

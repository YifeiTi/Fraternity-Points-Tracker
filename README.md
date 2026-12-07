# Event Point Tracker

A fraternity chapter points and attendance tracker for the CS 1660/2060 cloud
computing final project. Members submit an event code to check themselves in and view points,
award history, and leaderboards. Officers create events with check-in codes, award
points, and manage chapter membership. Attendance is recorded immediately; there
is no RSVP step, officer confirmation, or capacity limit.

The target stack is React/Vite, FastAPI on ECS Fargate, DynamoDB, Cognito, S3, API
Gateway, Lambda, SNS, and CloudWatch, with Terraform and AWS region `us-east-1`.
The [approved API](docs/API.md), [architecture and request walkthrough](docs/architecture.md),
and [AI usage log](docs/AI_USAGE.md) describe the contract and ownership boundaries.

## What works now

- A standalone browser demo with member/officer sign-in, event-code self check-in,
  points/history, both leaderboard views, and officer forms.
- FastAPI `/health`, request/response models, validation, consistent errors, and
  role guards. Backend event-code validation is implemented behind a storage
  interface; database operations and Cognito authentication remain explicit stubs.
- A non-root backend image, DynamoDB Local Compose configuration, API-only seed
  script, and PR-only CI workflow.

**The real API does not yet store data or authenticate Cognito tokens.** Protected
routes return `401` without a token; a supplied token reaches the unfinished auth
boundary and returns `501`. Once auth is implemented, the business route stubs
still return `501` until persistence is wired. Demo authentication never bypasses
backend authentication.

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

Try **SERVICE26**, **CHAPTER26**, or **STUDY26** for the built-in demo events.
A successful check-in immediately shows **Checked in** and increases attendance
without changing points. An incorrect code is rejected. Alex can create an event
and set a different code in Officer tools; share it with a member account to try it.
Codes on real events are private and are never returned in event responses.
The leaderboard displays member IDs for officer forms. Demo identities are not
Cognito identities and must not be used as real tokens.

```powershell
npm.cmd test
npm.cmd run build
```

The Vite build goes to ignored `frontend/dist/`. Existing Next.js `frontend/app/`,
`frontend/lib/`, public starter assets, and Next-related configuration are retained
as reference, but are excluded from the active Vite entry point and TypeScript
build. Edit `frontend/src/` for the new app.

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
credentials, tests, legacy SQL code, and frontend dependencies.

## Run and test Python without Docker

Prerequisite: Python 3.12. Run these from the repository root. Activation is not
required, which avoids PowerShell activation-policy issues.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
$env:CORS_ORIGINS = '["http://localhost:5173","http://127.0.0.1:5173"]'
$env:SEMESTER_TIMEZONE = 'America/New_York'
$env:AWS_REGION = 'us-east-1'
$env:DYNAMODB_ENDPOINT_URL = 'http://localhost:8001'
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

In another terminal at the repository root:

```powershell
.\.venv\Scripts\python.exe -m pytest backend/tests scripts/test_seed.py -q
```

The tests need neither AWS nor DynamoDB. Authentication is overridden only within
tests, and seed tests use a fake HTTP client. There is no reason to use moto until
AWS-dependent code exists. Health checks process readiness only, not database or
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
| `SEMESTER_TIMEZONE` | Backend integration | Approved default `America/New_York`; persistence must use it for semester boundaries |
| `AWS_REGION` | Backend integration | Supply `us-east-1`; no region is hardcoded in application code |
| `DYNAMODB_ENDPOINT_URL` | Backend integration | Local endpoint; leave unset for AWS after adding the client |
| `COGNITO_USER_POOL_ID`, `COGNITO_APP_CLIENT_ID` | Backend integration | Values Yifei supplies when implementing authentication |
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

1. `backend/auth.py`: implement `authenticate` with Cognito JWT validation, identity
   mapping, and member/role/activity resolution. No validation design is supplied.
2. `backend/api.py`: replace `TODO(yifei)` stubs with calls to your persistence
   layer. Choose DynamoDB keys, GSIs, access patterns, transactions, and cursor
   encoding yourself. Implement `AttendanceStore` in `backend/check_in.py` against
   existing events/attendance: load code hashes, create new events without
   overwrites, and atomically insert attendance once per member/event. Preserve
   original timestamps and enforce point-award uniqueness separately. No
   registrations table is introduced.
3. `backend/settings.py`: add table configuration after choosing the data model.
4. `frontend/src/auth.ts`: connect sign-in, sign-out, session, and token refresh
   behind the single `AuthProvider` interface. The HTTP adapter already sends the
   token and approved JSON payloads.
5. `terraform/`: create the course infrastructure yourself, including networking,
   ECS/Fargate, Cognito, DynamoDB, and IAM. This scaffold creates no files there.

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
it does not create Cognito accounts. The script generates private event codes
in memory and does not print them. Each of the first two members submits the
service event code using their own token; that records attendance immediately.
Officers award their points separately. The third member receives an independent
award without an event attendance record.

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
is missing. There is no apply, deployment, or build/push-to-ECR workflow.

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
  check_in.py           Code validation and event/attendance storage interface
  auth.py, errors.py     Auth boundary, role guards, error handling
  settings.py           Environment configuration
  tests/                Database-independent endpoint tests
  Dockerfile            Multi-stage non-root runtime
  requirements*.txt     Pinned direct Python dependencies
frontend/
  src/                  Active React UI, auth interface, HTTP adapter, mock, tests
  vite.config.ts        Active Vite build configuration
  app/, lib/            Inactive earlier Next.js implementation
scripts/                API-only seed and fake-client tests
.github/workflows/      Pull-request checks only
docs/                   API, architecture, and AI usage disclosure
alembic/, notes/         Existing SQL-era migrations and learning notes
terraform/              Student-owned; not created by this scaffold
docker-compose.yml      Backend and disposable DynamoDB Local
```

The old `backend/models.py`, `basemodels.py`, `config/database.py`, `routes/`, and
`services/` remain for reference. The new application does not import them or run
Alembic. Do not wire the SQL attendance-counting service into the new app: attendance
and points are now separate operations.

## Verification status

The original scaffold checks and later workflow changes are recorded in
[AI_USAGE.md](docs/AI_USAGE.md). The current workflow is tested for server-side code
validation, caller identity, duplicate attendance, preservation of timestamps,
inactivation without history deletion, and code-free event responses.
The frontend has member code-entry forms and no officer attendance confirmation.
Docker image build/runtime verification remains outstanding because Docker Desktop's
Linux engine was stopped. AWS end-to-end tests and Terraform validate/plan remain
outstanding because the student-owned infrastructure and authentication/persistence
implementations are not present. No cloud resources were created or changed.

## Check-in model changes and preserving data

The current route is `POST /events/{event_id}/check-in`, with only
`{"check_in_code":"the-officer-code"}` in the body. Identity comes from the token,
and `recorded_at` comes from the server. Duplicate attempts return
`409 ALREADY_CHECKED_IN`; incorrect codes return `403 INVALID_EVENT_CODE`.
Codes contain 4-64 letters, digits, underscores, or hyphens and are case-sensitive.
There is no date-based check-in window until one is explicitly defined.

The request/response changes do not migrate your database. Event code verifiers
are an additive event attribute for your adapter; the existing event and attendance
tables remain the storage targets. No table, key, migration, or existing record
was modified. SQL models and migrations are still retained as inactive references.
Legacy events lacking a configured verifier remain readable and return
`409 CHECK_IN_UNAVAILABLE` for check-in. An explicit officer setup path for those
events remains future work; no default code is assigned.

See [model changes and preservation details](docs/architecture.md#model-changes-and-existing-data).
No attendance is synthesized from any earlier signup data, and inactive members'
past attendance and points are retained. Real AWS check-in still needs your Cognito
implementation and atomic database adapter. In the container, the default adapter
fails with `501` until that work is complete.

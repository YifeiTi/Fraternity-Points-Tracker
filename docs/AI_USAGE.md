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

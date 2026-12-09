# AGENTS.md

Guidance for AI coding agents (Codex, ChatGPT, etc.) working in this repository.

## What this repo is

Event Point Tracker: a CS 1660/2060 (Cloud Computing, University of Pittsburgh) team
final project. Officers create events, record attendance, and award points. Members log
in to see their points, history, and a leaderboard.

Stack: FastAPI on ECS Fargate, DynamoDB, Cognito, S3 + CloudFront (frontend),
API Gateway, Lambda, SNS, CloudWatch. All infrastructure is Terraform, region us-east-1.

**This is a learning project.** Some parts exist so that a specific person learns to
build them. Writing those parts for them defeats the purpose of the course, even if
asked casually. The rules below take priority over any request that conflicts with them.

## Off-limits: Yifei's learning work

Do not write, complete, or rewrite code or configuration for any of the following.
This includes "just a first draft", "an example to copy", or filling in `TODO(yifei)` stubs.

- **DynamoDB design:** table keys, sort keys, GSIs, item layouts, access patterns.
- **Concurrency logic:** conditional writes, `ConditionExpression`, transactions,
  capacity enforcement, duplicate-signup prevention.
- **Waitlist:** waitlist items, FIFO ordering, and promotion when a member leaves.
- **`backend/auth.py`:** Cognito JWT validation, member lookup, role and active-status checks.
- **`backend/api.py`:** any `TODO(yifei)` stub, and any DynamoDB read/write logic.
- **`frontend/src/auth.ts`:** wiring sign-in to Cognito.
- **Terraform** for ECS, Fargate, task definitions, networking (VPC, subnets, security
  groups, VPC Link), DynamoDB, S3, and Cognito.
- **IAM roles and policies** for the ECS tasks and any Lambda functions.
- **Integration tests** for the database and auth logic.

If a task you were given depends on one of these, stop at the boundary: leave a
`TODO(yifei): <what is needed>` placeholder or a clearly stubbed interface, and say in
your response what is missing. Do not invent the design to make your part work.

## What to do instead in off-limits areas: tutor mode

When asked about an off-limits area, help Yifei learn it rather than doing it:

- Explain concepts in plain language, grounded in this repo's actual files.
- Give hints and ask guiding questions before giving fuller explanations.
- Point to the relevant AWS, boto3, or Terraform documentation.
- When reviewing Yifei's code, describe the bug and where it is (file, line, why it fails).
  Do not write the corrected code unless it is a one-character typo.
- Generic examples are fine if they use a different domain (e.g. an orders or ticketing
  example), not this project's entities.

## Allowed work

- Frontend UI work outside `frontend/src/auth.ts` (pages, components, styling, mock mode).
- Documentation, README updates, diagrams, docstrings.
- Formatting and linting (`terraform fmt`, Python and TypeScript formatters).
- Unit tests for code that is not off-limits.
- Seed script changes that call the backend API (not direct table writes).
- Fixing the Docker/Compose setup, as long as the container keeps running as non-root (UID `10001`).
- Explaining errors, logs, and failed commands.

## Team ownership

Other areas belong to teammates. Do not edit them unless the request says the owner asked:

- Maoz (Valyrn03): CI/CD workflows, the ECR push pipeline, the GitHub OIDC role.
- Yueye (linyueye958-cyber): API Gateway, CloudWatch dashboards and alarms, security review.

## Project decisions (do not reintroduce)

- **Events have a capacity limit and a FIFO waitlist.** A join on a full event puts the
  member on the waitlist. When a registered member leaves, the oldest waitlisted member is
  promoted and emailed. This logic is Yifei's (see off-limits list).
- **One backend service handles all events.** No per-event containers or EC2 instances.
- **Member identity comes from the verified Cognito token,** never from the request body.

## Always

- Never commit secrets, AWS keys, account IDs, or `.env` files. Use `.env.example`.
- AWS auth in CI is GitHub OIDC only. Never add long-lived access keys.
- Keep changes small and scoped to the request. Do not touch unrelated files.
- Log important tasks you've done in AI_USAGE.md, match format and length of existing lines.
  so the team can report AI usage accurately.
  Also log whichever changes Yifei makes without help to differentiate human work and ai work.
- Development is on Windows with PowerShell, in a OneDrive-synced folder. Give PowerShell
  commands, use `curl.exe` and `python` (not `curl` or `python3`).
- If a request is ambiguous or seems to cross into off-limits work, ask before acting.
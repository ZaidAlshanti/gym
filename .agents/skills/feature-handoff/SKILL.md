---
name: feature-handoff
description: >-
  Generate a reproducible manual verification checklist and update docs/handoff.md
  after implementing a feature. Use at the end of a feature session or when
  preparing a feature for review and manual QA.
---

# Feature Handoff

Ensure every implemented feature has a clear, reproducible manual verification process and a documented handoff in `docs/handoff.md`.

## Procedure

1. **Inspect Changes**
   - Review `git status` and `git diff --name-only` (or modified files) to list all changed files, new routes, Server Actions, Route Handlers, and schema/migration changes.
   - Identify which roles (`ADMIN`, `TRAINER`, `MEMBER`) and unauthenticated callers are affected.

2. **Collect Verification State**
   - Record exact commands executed (`pnpm lint`, `pnpm typecheck`, `pnpm test`, migrations, etc.) and their observed pass/fail results.
   - Clearly separate **automated test coverage** from **manual verification** still required.
   - Explicitly list any incomplete, stubbed, or unverified functionality and known issues.

3. **Build the Manual Testing Checklist**
   - Document prerequisites (seed data, env vars, Docker services, Redis/PostgreSQL state) and test accounts per role (`ADMIN`, `TRAINER`, `MEMBER`).
   - Include concrete steps and expected results for:
     - **Positive**: Happy-path behavior for each authorized role.
     - **Negative**: Invalid inputs, missing fields, malformed payloads, and expected error states.
     - **Boundary**: Empty states, limits, pagination, concurrent/duplicate actions, edge values.
     - **Authorization & IDOR**: Cross-user access attempts (e.g., `MEMBER` A accessing `MEMBER` B's records, `TRAINER` accessing unassigned `MEMBER` data, `MEMBER` calling `ADMIN`/`TRAINER` actions).

4. **Update `docs/handoff.md`**
   - Create `docs/handoff.md` if it does not exist, or prepend/append a dated section for the current feature without erasing prior entries unless requested.
   - Include these sections:
     - **Feature Summary** & affected roles
     - **Changed Files**
     - **Database Changes** (schema, migrations, seed updates, or `None`)
     - **Commands & Automated Test Results**
     - **Known Issues / Unverified Scope**
     - **Manual Verification Checklist** (prerequisites, test accounts, test cases with expected results)

## Constraints

- **Never** mark or claim manual tests as performed unless the user explicitly confirmed they were executed.
- Only report automated commands and results directly observed in this session.

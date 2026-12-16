# Gym Management System — Engineering Rules

## Git Workflow
- Never work on, commit to, or modify `main`.
- Create and switch to a dedicated `feat-*` branch before making changes.
- Keep commits focused and descriptive.

## Quality Gates
- Before completing any task, run and pass all three:
  - `pnpm lint`
  - `pnpm typecheck`
  - `pnpm test`
- Never bypass checks, suppress errors, or claim success without execution.

## Architecture & Engineering
- Follow Next.js App Router conventions (check `node_modules/next/dist/docs/`).
- Use Server Components by default; use Client Components only for interactivity.
- Keep business logic out of UI components.
- Use Drizzle ORM for database access; wrap multi-step atomic operations in PostgreSQL transactions.
- Use Redis for appropriate caching and ephemeral data.
- Follow strict TypeScript conventions; validate all external inputs with Zod.

## Authentication & Authorization
- Enforce server-side RBAC with exactly three roles: `ADMIN`, `TRAINER`, `MEMBER`.
- Never trust client-side role checks.
- Enforce authorization inside all server-side operations, including Server Actions and Route Handlers.
- Apply least-privilege access and validate resource ownership/relationships on every protected operation.

## Security Requirements
- Prevent IDOR: verify the authenticated user is authorized for the specific requested resource.
- Never rely on client-provided IDs as proof of ownership.
- Prevent mass assignment and unauthorized property updates; explicitly pick allowed fields.
- Validate and sanitize untrusted input; protect against SQL injection, privilege escalation, and sensitive data exposure.
- Never expose secrets or sensitive server data to Client Components.

## Development Discipline
- Inspect existing architecture before modifying files.
- Prefer small, focused changes; avoid unnecessary dependencies and abstractions.
- Never invent APIs, database schemas, or existing functionality.
- Update relevant documentation when architecture or behavior changes.

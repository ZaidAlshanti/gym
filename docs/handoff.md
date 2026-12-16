# Feature Handoff — Phase 1: Database Foundation, Auth, RBAC & IDOR Protection

**Date:** 2026-12-17  
**Branch:** `feat-init`

---

## 1. Phase 1 Implementation Summary
Implemented the Phase 1 backend foundation for the Gym Management System:
- **Database Architecture (Drizzle ORM + PostgreSQL):** Four normalized tables (`users`, `memberships`, `gym_classes`, `bookings`) with PostgreSQL enums, check constraints, foreign-key deletion policies, and performance indexes.
- **Session Authentication (Redis + HTTPOnly Cookies):** Registration, login, and logout using Argon2id password hashing, 256-bit random session tokens stored as SHA-256 hashes in Redis, session rotation on authentication, and Origin/Referer/Sec-Fetch-Site CSRF protection.
- **Server-Side RBAC:** Centralized `server-only` utilities (`getCurrentUser`, `requireAuthenticatedUser`, `requireRole`, `requireOwnership`, and permission matrix helpers) enforced in every Route Handler and service.
- **Strict IDOR & Concurrency Protection:** Ownership-scoped database queries, non-disclosing `404` responses for unauthorized foreign resources, strict Zod schemas preventing mass assignment, user-scoped Redis cache keys, and `SELECT ... FOR UPDATE` row-level locking inside PostgreSQL transactions for capacity-safe class bookings.

**Affected Roles:** Unauthenticated callers, `MEMBER`, `TRAINER`, `ADMIN`.

---

## 2. Database Schema & Relationship Overview
Defined in `db/schema.ts`:
- **`users`**: `id` (UUID PK), `email` (case-insensitive unique index on `lower(email)`), `password_hash`, `name`, `role` (`user_role` enum: `ADMIN`, `TRAINER`, `MEMBER`), `is_active`, `created_at`, `updated_at`. Indexes on `role`, `is_active`, and `(role, is_active)`.
- **`memberships`**: `id` (UUID PK), `user_id` (FK -> `users.id`, `ON DELETE CASCADE`), `plan_name`, `status` (`membership_status` enum: `ACTIVE`, `EXPIRED`, `CANCELLED`, `PAUSED`), `start_date`, `end_date`, `created_at`, `updated_at`. Check constraint `end_date > start_date`. Indexes on `user_id`, `(status, end_date)`, and `(user_id, status, end_date)`.
- **`gym_classes`**: `id` (UUID PK), `name`, `description`, `trainer_id` (FK -> `users.id`, `ON DELETE RESTRICT`), `capacity`, `starts_at`, `ends_at`, `created_at`, `updated_at`. Check constraints `capacity > 0` and `ends_at > starts_at`. Indexes on `trainer_id`, `starts_at`, and `(starts_at, ends_at)`.
- **`bookings`**: `id` (UUID PK), `member_id` (FK -> `users.id`, `ON DELETE CASCADE`), `class_id` (FK -> `gym_classes.id`, `ON DELETE CASCADE`), `status` (`booking_status` enum: `CONFIRMED`, `CANCELLED`), `created_at`, `updated_at`. Unique index on `(member_id, class_id)`. Indexes on `member_id`, `class_id`, `(member_id, status)`, and `(class_id, status)`.

### Migration Commands & Status
- **Migration file generated:** `drizzle/0000_perfect_loners.sql`
- **Commands:**
  - `pnpm db:generate` (`drizzle-kit generate`)
  - `pnpm db:migrate` (`drizzle-kit migrate`)
- **Status:** Applied cleanly to both `gym` (`DATABASE_URL`) and `gym_test` (`TEST_DATABASE_URL`) databases.

---

## 3. Authentication & Session Architecture
- **Password Hashing (`lib/auth/password.ts`):** `@node-rs/argon2` using Argon2id (`memoryCost: 19456`, `timeCost: 2`, `parallelism: 1`) and timing-safe verification. Login performs a dummy Argon2id verification when an email is not found and always returns `"Invalid email or password"`.
- **Sessions (`lib/auth/session.ts` & `lib/redis.ts`):**
  - 32-byte `crypto.randomBytes` token (`base64url`).
  - Stored in Redis as `gym:session:<sha256(token)>` with 7-day TTL (`604800`s) and indexed under `gym:user_sessions:<userId>` for bulk revocation on user deactivation.
  - Cookie `gym_session` attributes: `httpOnly: true`, `secure: process.env.NODE_ENV === "production"`, `sameSite: "lax"`, `path: "/"`, `maxAge: 604800`.
  - Session ID is rotated on registration and login (`rotateSession`) to prevent session fixation.
- **CSRF Protection (`lib/auth/csrf.ts`):** `verifyCsrf(request)` enforces `Sec-Fetch-Site` and `Origin`/`Referer` host matching on state-changing Route Handlers (`POST`, `PATCH`, `DELETE`).

---

## 4. RBAC Permission Matrix

| Operation | ADMIN | TRAINER | MEMBER |
| :--- | :--- | :--- | :--- |
| View users | Yes (`GET /api/users/[id]`) | Restricted (own profile) | Own profile |
| Manage memberships | Yes (`GET/POST /api/memberships`, `GET/PATCH /api/memberships/[id]`) | No (`403`) | View own (`GET /api/memberships`, `GET /api/memberships/[id]`) |
| Create gym classes | Yes (`POST /api/classes`) | Yes (assigned to self only) | No (`403`) |
| Manage assigned classes | Yes (`PATCH/DELETE /api/classes/[id]`) | Own classes only | No (`403`) |
| View class rosters | Yes (`GET /api/classes/[id]/roster`) | Assigned classes only | No (`403`) |
| Book classes | Yes (`POST /api/bookings`) | Yes (`POST /api/bookings`) | Yes (`POST /api/bookings`) |
| View bookings | Yes (`GET /api/bookings`, `GET /api/bookings/[id]`) | Assigned classes only | Own bookings only |

---

## 5. IDOR Protections Implemented
- **Identity Resolution:** Authenticated actor is always resolved server-side via `requireAuthenticatedUser()` from the Redis session and active PostgreSQL `users` record.
- **Query Scoping:**
  - `MEMBER` profile, membership, and booking reads/cancellations are scoped with `eq(..., actor.id)` and return non-disclosing `404` for foreign UUIDs.
  - `TRAINER` class updates, deletions, roster reads, and booking reads are scoped with `eq(gymClasses.trainerId, actor.id)` and return non-disclosing `404` for other trainers' classes.
- **Mass Assignment Prevention:** All Zod schemas (`lib/validators/*.ts`) use `.strict()` and services explicitly pick allowed fields (`registerUser` forces `role: "MEMBER"`, `bookClass` forces `memberId: actor.id`, `createGymClass` for `TRAINER` forces `trainerId: actor.id`).
- **Cache Isolation:** Redis profile cache keys are scoped by `gym:cache:user:<userId>:profile` and only accessed after `canViewUser(actor, targetUserId)` passes.

---

## 6. Important Files Created or Modified
- **Config & Env:** `.env.example`, `drizzle.config.ts`, `vitest.config.mts`, `package.json`
- **Database:** `db/schema.ts`, `db/index.ts`, `drizzle/0000_perfect_loners.sql`
- **Core Auth, Redis & RBAC:** `lib/errors.ts`, `lib/redis.ts`, `lib/http.ts`, `lib/auth/password.ts`, `lib/auth/session.ts`, `lib/auth/csrf.ts`, `lib/auth/rbac.ts`
- **Validators:** `lib/validators/auth.ts`, `lib/validators/membership.ts`, `lib/validators/gym-class.ts`, `lib/validators/booking.ts`
- **Services:** `lib/services/auth.service.ts`, `lib/services/user.service.ts`, `lib/services/membership.service.ts`, `lib/services/gym-class.service.ts`, `lib/services/booking.service.ts`
- **Route Handlers:**
  - `app/api/auth/register/route.ts`
  - `app/api/auth/login/route.ts`
  - `app/api/auth/logout/route.ts`
  - `app/api/auth/me/route.ts`
  - `app/api/users/[id]/route.ts`
  - `app/api/memberships/route.ts`
  - `app/api/memberships/[id]/route.ts`
  - `app/api/classes/route.ts`
  - `app/api/classes/[id]/route.ts`
  - `app/api/classes/[id]/roster/route.ts`
  - `app/api/bookings/route.ts`
  - `app/api/bookings/[id]/route.ts`
- **Tests:** `tests/setup/env.ts`, `tests/setup/server-only.ts`, `tests/helpers/test-env.ts`, `tests/database.test.ts`, `tests/auth.test.ts`, `tests/rbac.test.ts`, `tests/idor.test.ts`

---

## 7. Environment Variables Required
- `DATABASE_URL` — PostgreSQL connection string for application runtime and `drizzle-kit` migrations.
- `TEST_DATABASE_URL` — Isolated PostgreSQL connection string used when `NODE_ENV=test`.
- `REDIS_URL` — Redis connection string for session storage and scoped profile caching.

---

## 8. Commands & Automated Test Results
All checks below were executed after the final code edit:
- `pnpm lint` (`eslint`): **Passed** (exit code `0`)
- `pnpm typecheck` (`tsc --noEmit`): **Passed** (exit code `0`)
- `pnpm test` (`vitest run --passWithNoTests`): **Passed** — **4 test files, 19 tests passed**:
  - `tests/database.test.ts` (5 passed): user unique email, membership FK & date check, class FK/capacity/time checks, duplicate booking prevention, concurrent capacity enforcement.
  - `tests/auth.test.ts` (7 passed): registration, duplicate rejection, login + session rotation, expired session rejection, logout + Redis revocation, production `Secure` cookie attributes, CSRF cross-origin blocking.
  - `tests/rbac.test.ts` (4 passed): unauthenticated `401`, `ADMIN`, `TRAINER`, and `MEMBER` permission matrix enforcement.
  - `tests/idor.test.ts` (3 passed): cross-member profile/membership/booking/cache isolation, cross-trainer class/roster isolation, role escalation and ownership tampering rejection.

---

## 9. Security Audit Findings
Executed via `security-audit` skill:
- **LOW (Fixed & Re-verified):** `updateGymClass` in `lib/services/gym-class.service.ts` previously allowed an `ADMIN` updating `trainerId` to rely solely on the `users.id` FK without verifying the target user's `role` (`TRAINER`/`ADMIN`) and `isActive` status. Added explicit validation matching `createGymClass` and re-ran `pnpm lint`, `pnpm typecheck`, and `pnpm test`.
- **No remaining CRITICAL, HIGH, or MEDIUM findings** in Phase 1 scope.

---

## 10. Known Limitations & Unverified Scope
- **Manual HTTP / Browser Verification Pending:** All automated tests invoke Route Handlers directly against real PostgreSQL and Redis with a mocked `next/headers` cookie jar. Live Next.js HTTP server (`pnpm dev` / `pnpm start`) end-to-end cookie round-trips in a browser or `curl` have **not** been manually executed yet.
- **No UI Pages Yet:** Phase 1 covers backend database, auth, RBAC, IDOR, and API routes; frontend login/dashboard UI is deferred to Phase 2.
- **No Seed Script:** Initial `ADMIN` and `TRAINER` accounts must be created via database/SQL or a future seed script, as self-registration strictly assigns `MEMBER`.

---

## 11. Manual Verification Checklist (Not Yet Executed)

### Prerequisites
1. PostgreSQL running on `127.0.0.1:5432` with `gym` database migrated (`pnpm db:migrate`).
2. Redis running on `127.0.0.1:6379`.
3. `.env` configured with `DATABASE_URL` and `REDIS_URL`.
4. Start app: `pnpm dev` (runs on `http://localhost:3000`).
5. Prepare one `ADMIN`, one `TRAINER`, and two `MEMBER` accounts (`Member A`, `Member B`).

### Checklist
- **Positive (Auth & Roles)**
  - [ ] `POST /api/auth/register` creates `MEMBER`, sets `HttpOnly`, `SameSite=Lax` `gym_session` cookie, and returns `201` without `passwordHash`.
  - [ ] `POST /api/auth/login` rotates `gym_session` cookie and `GET /api/auth/me` returns the authenticated user.
  - [ ] `ADMIN` can `POST /api/memberships`, `POST /api/classes` (assigning a `TRAINER`), and `GET /api/classes/[id]/roster`.
  - [ ] `TRAINER` can `POST /api/classes` (self-assigned), `PATCH /api/classes/[id]` (own class), and `GET /api/classes/[id]/roster` (own class).
  - [ ] `MEMBER` can `POST /api/bookings`, `GET /api/bookings`, and `DELETE /api/bookings/[id]` for their own booking.
  - [ ] `POST /api/auth/logout` clears `gym_session` cookie and subsequent `GET /api/auth/me` returns `401`.
- **Negative & Boundary**
  - [ ] Duplicate registration with same email (different casing) returns `409`.
  - [ ] `POST /api/auth/login` with wrong password returns `401` `"Invalid email or password"`.
  - [ ] Cross-origin `POST` with mismatched `Origin` header returns `403`.
  - [ ] Booking a full class or booking the same class twice returns `409`.
- **Authorization & IDOR**
  - [ ] Unauthenticated `GET /api/auth/me`, `GET /api/bookings`, `GET /api/memberships` return `401`.
  - [ ] `MEMBER A` requesting `MEMBER B`'s `/api/users/[id]`, `/api/memberships/[id]`, or `/api/bookings/[id]` receives `404`.
  - [ ] `MEMBER` calling `POST /api/classes` or `GET /api/classes/[id]/roster` receives `403`.
  - [ ] `TRAINER A` calling `PATCH /api/classes/[id]` or `GET /api/classes/[id]/roster` on `TRAINER B`'s class receives `404`.

---

## 12. Suggested Next Implementation Steps (Phase 2)
1. Add a reproducible database seed script (`db/seed.ts`) for initial `ADMIN` and `TRAINER` accounts.
2. Build Server Component pages and Client Component forms for login, registration, class schedule, and member bookings.
3. Add rate limiting (Redis-backed) on `/api/auth/login` and `/api/auth/register`.

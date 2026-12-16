---
name: security-audit
description: >-
  Perform a defensive, code-focused security review of the gym management
  application. Use when auditing features, PRs, routes, Server Actions, database
  queries, Redis usage, or Docker/Next.js configuration for vulnerabilities.
---

# Security Audit

Perform a defensive, code-focused security review prioritizing exploitable vulnerabilities over theoretical concerns.

## Audit Scope

Inspect the relevant codebase across these five areas:

1. **Authentication & RBAC**
   - Session/auth enforcement on all protected routes, Server Actions, and Route Handlers.
   - Server-side role verification (`ADMIN`, `TRAINER`, `MEMBER`)—flag any reliance on client-supplied roles or UI-only guards.
   - Role escalation paths (e.g., self-registration or profile update accepting `role`).

2. **IDOR & Resource Ownership**
   - Cross-user resource access (e.g., `MEMBER` viewing/modifying another `MEMBER`'s bookings, payments, or profile).
   - Trainer/member relationship enforcement (e.g., `TRAINER` accessing members not assigned to them).
   - Unauthorized modification/deletion via predictable IDs without server-side ownership checks.

3. **Input & Database Security**
   - Zod validation coverage on all external inputs (Route Handlers, Server Actions, query params).
   - Drizzle query safety and SQL injection exposure (e.g., unsafe `sql.raw` or string interpolation).
   - Mass assignment (spreading request bodies directly into `.insert()` / `.update()`).
   - Transaction integrity for multi-step mutations (e.g., membership/booking/payment state changes).

4. **Next.js Security**
   - Server Actions authorization and input validation (treated as public HTTP endpoints).
   - Route Handler protection and proper HTTP status codes (`401` vs `403`).
   - Server/client trust boundaries: sensitive data or secrets passed in props to Client Components.
   - Cookie/session flags (`httpOnly`, `secure`, `sameSite`) and Next.js cache isolation (preventing cross-user data leakage).

5. **Redis & Infrastructure**
   - Sensitive data stored unencrypted or with excessive TTL in Redis.
   - Cache key isolation (user/role-scoped keys to prevent cross-tenant/cross-user reads).
   - Session storage/invalidation security.
   - Environment variable handling (`NEXT_PUBLIC_` leaks) and Docker Compose exposed ports, default credentials, or insecure service bindings.

## Output Format

Group findings by severity (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`). For each finding, provide:
- **Severity**: `CRITICAL` | `HIGH` | `MEDIUM` | `LOW`
- **Location**: File path and symbol/line range
- **Vulnerability**: Clear description of the flaw
- **Impact**: Realistic exploit scenario and consequence
- **Remediation**: Concrete, minimal code/config fix
- **Verification**: Steps to confirm the fix works

If no issues are found in an audited area, state what was checked.

## Constraints

- **Never** modify code automatically during an audit unless explicitly requested.
- **Do not** claim a vulnerability is fixed without verifying the applied change.
- Cite only file paths, symbols, and behaviors directly observed in the codebase.

- Phase 2a done: users + sessions collections, Argon2id hashing, /auth/register (dev only), /auth/login, /auth/logout, /auth/me, global AuthGuard (@Public() opt-out), lockout after 5 failures (15 min), audit_logs. Files: apps/api/src/{auth,users,audit}

- Current phase: Phase 2 – Authentication and sessions
- Current task: Phase 2b (platform admin + MFA, password reset, session list/revoke)
- Last updated: 2026-12-20

- Phase 2a: users + sessions collections, Argon2id hashing, /auth/register (dev only), /auth/login, /auth/logout, /auth/me, global AuthGuard (@Public() opt-out), lockout after 5 failures (15 min), audit_logs. Files: apps/api/src/{auth,users,audit}
- Phase 1: monorepo, shared packages (shared-types, permissions, validation), NestJS health API + response envelope + exception filter, Next.js status page + subdomain middleware, Atlas connection

- Database: MongoDB Atlas (no local Docker). apps/api/.env holds MONGODB_URI, never committed.
- Shell: Windows PowerShell. Test account admin@test.com is dev-only.

- /auth/register is dev-only, replace with invitation flow in Phase 3
- Redis not used yet
- @parcel/watcher build script is disallowed in pnpm-workspace.yaml (allowBuilds: false)


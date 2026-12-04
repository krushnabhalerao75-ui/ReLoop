# PROJECT MEMORY

## Current State
- **Backend status**: Moved into standalone `backend/` package (`backend/src/`, `backend/tests/`, `backend/package.json`), with Vite `/api` proxy configured at root.
- **Current module**: Separate `backend/` folder structure & verification.
- **Current implementation phase**: Phase 1 — MVP Backend Ready (pending `MONGODB_URI` runtime check against live MongoDB cluster).

## Completed
- `/docs` AI Context System (14 core docs + `MEMORY.md`)
- Config, logger, constants, centralized `errorHandler`, Zod validation, `Idempotency-Key` middleware
- Security middlewares: Helmet, CORS, rate limiter, server-resolved `tenantId`, scrypt hashing, HMAC-SHA256 Bearer & short-lived evidence tokens, RBAC + verification + block enforcement
- 16 Mongoose models (`server/models/`) with `tenantId`-prefixed compound/unique indexes
- Dual persistence repositories: `MongoReloopRepository` (`MONGODB_URI`) and `JsonReloopRepository` (dev/test fallback)
- All domain modules: `system`, `auth`, `verification`, `profile`, `listing` (+ bundles & uploads), `favorite`, `request` (atomic one-buyer), `handover` (dual confirmation), `review` (completion-gated), `dashboard`, `notifications` + `outboxWorker`, `report`, `admin` + `audit`
- Unit & integration test suites (`tests/unit/security.test.ts`, `tests/integration/api.test.ts`: 13/13 passing)

## In Progress
- None (awaiting `MONGODB_URI` provisioning for MongoDB runtime verification).

## Important Decisions
- Preserved `/api/*` paths and `{ error, fieldErrors }` response fields alongside `{ success: false, code, message, requestId }` for zero-breakage compatibility with `src/lib/api.ts` (DEC-001, DEC-002).
- `MongoReloopRepository` is primary when `MONGODB_URI` is set; `JsonReloopRepository` is automatic fallback in dev/test when `MONGODB_URI` is unset (DEC-003).
- Demo quick-login (`/api/auth/demo-accounts`, `/api/auth/demo-login`) is gated by `ALLOW_DEMO_AUTH` (default `true` in non-production, `false` in production) (DEC-007).
- `requireStudentMiddleware`, `requireUnblockedStudentMiddleware`, `requireVerifiedStudentMiddleware`, and `requireAdminMiddleware` self-resolve `req.auth` via `ensureAuthenticated()` so route chains cannot omit auth resolution.

## Important Constraints
- Client-supplied `tenantId` is always ignored; `env.activeTenantId` (`met-iom` default) is authoritative.
- No hard deletion of users, listings, handovers, reviews, reports, or audit logs.
- Private ID evidence (`data/private-ids`) is isolated from `/api/uploads/*` and served with `Cache-Control: private, no-store`.
- Windows environment: use `npm.cmd` / `.\node_modules\.bin\*.cmd` in PowerShell (script execution policy blocks `.ps1`); `mongod` is not installed locally.

## Known Issues
- Live MongoDB execution (`MongoReloopRepository`) is type-checked only; needs runtime verification once `MONGODB_URI` is provisioned.

## Next Actions
- Expand integration tests for remaining admin/report/bundle/exchange/cancel/notification flows.
- Verify live server startup (`tsx server.ts`) and `/api/health` + frontend serving.
- Finalize `MEMORY.md`, `TODO.md`, and `CHANGELOG.md`.

## Important Files
- `backend/src/server.ts` — Standalone Express backend entrypoint and graceful shutdown
- `backend/src/app.ts` — Express app assembly (`helmet`, `cors`, `json`, `requestContext`, `/api`, `errorHandler`)
- `backend/src/config/env.ts` — Environment validation & `activeTenantId` resolution
- `backend/src/middlewares/auth.ts` — Bearer token verification, revocation check, role/verified/block guards
- `backend/src/repositories/index.ts` — Active repository selector (`MongoReloopRepository` vs `JsonReloopRepository`)
- `backend/src/repositories/mongoStore.ts` — MongoDB persistence & atomic conditional updates
- `backend/src/repositories/jsonStore.ts` — JSON file persistence with mutex lock
- `backend/src/jobs/outboxWorker.ts` — Async idempotent in-app notification worker
- `vite.config.ts` — Frontend dev server with `/api` proxy to `http://localhost:3000`
- `vercel.json` — Vercel edge rewrite `/api/:path*` → `https://reloop-2.onrender.com/api/:path*`
- `docs/API_CONTRACT.md` — Full `/api/*` endpoint specification

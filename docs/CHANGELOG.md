# ReLoop — Changelog

## [2026-12-04]
### Added
- Created `/docs` AI Context System (14 core docs + `MEMORY.md`).
- Implemented modular layered backend under `server/`: `config/`, `constants/`, `utils/`, `middlewares/`, `validators/`, `models/`, `repositories/`, `services/`, `controllers/`, `routes/`, `jobs/`, `app.ts`.
- Added Mongoose schemas and `MongoReloopRepository` with `tenantId`-prefixed compound/unique indexes and atomic conditional state transitions.
- Added `JsonReloopRepository` fallback adapter for local development and offline testing when `MONGODB_URI` is unset.
- Added Zod input validation, centralized `errorHandler` preserving `{ error, fieldErrors }`, `Idempotency-Key` support, and background outbox notification worker.
- Added unit and integration test suites in `tests/unit/security.test.ts` and `tests/integration/api.test.ts` (13 passing tests covering auth, RBAC, verification, bundles/exchange, concurrent one-buyer accept, dual confirmation, review gating, favorites, reports, admin moderation, and error handling) and verified live server startup.

### Changed
- Extracted backend into a standalone `backend/` package (`backend/src/`, `backend/tests/`, `backend/package.json`, `backend/tsconfig.json`, `backend/.env.example`, `backend/.gitignore`, `backend/README.md`) and configured Vite `/api` proxy in `vite.config.ts`.
- Added root `vercel.json` rewriting `/api/:path*` to the live Render backend (`https://reloop-2.onrender.com/api/:path*`).
- Gated demo persona quick-login behind `ALLOW_DEMO_AUTH` (disabled by default in production).
- Updated root `package.json`, `tsconfig.json`, and `README.md`.

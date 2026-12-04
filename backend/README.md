# ReLoop Backend

Standalone Node.js / Express / TypeScript REST API for ReLoop (MET IOM single-college pilot).

## Structure
- `src/config/` — Environment validation, MongoDB connection, structured logger
- `src/constants/` — Domain constants and standard error codes
- `src/models/` — Mongoose schemas with `tenantId`-prefixed compound/unique indexes
- `src/repositories/` — `MongoReloopRepository` (`MONGODB_URI`) and `JsonReloopRepository` fallback
- `src/middlewares/` — Security headers, CORS, request context, rate limiter, auth/RBAC, Zod validation, idempotency, centralized error handler
- `src/validators/` — Zod schemas for request bodies and queries
- `src/services/` — Domain business logic and invariants
- `src/controllers/` — Thin HTTP handlers
- `src/routes/` — Express routers mounted under `/api`
- `src/jobs/` — Async outbox notification worker
- `src/app.ts` & `src/server.ts` — Express app and standalone server entrypoint
- `tests/` — Unit and integration tests

## Commands
```bash
npm install
npm run dev
npm run lint
npm test
npm start
```

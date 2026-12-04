# ReLoop — Architecture Decision Log

## DEC-001
- **Decision**: Keep a single-package modular monolith (`server.ts` + `server/`) and preserve `/api/*` route paths instead of migrating to `/api/v1/*` or splitting into `backend/package.json`.
- **Why**: The existing AI Studio React frontend (`src/lib/api.ts`, `src/pages/*`) calls `/api/*` directly, `package.json` runs `tsx server.ts`, and the Architecture PDF explicitly specifies one deployable Node.js/Express modular monolith.
- **Alternatives considered**: Moving backend to `/backend` with `/api/v1/` prefix and rewriting all frontend API calls.
- **Impact**: Zero frontend breakage while refactoring backend internals into clean layered modules (`config`, `models`, `repositories`, `services`, `controllers`, `routes`, `validators`, `middlewares`, `jobs`).
- **Date**: 2026-12-04

## DEC-002
- **Decision**: Preserve `{ error: string, fieldErrors?: Record<string, string> }` in JSON error responses while adding standard `success: false`, `code`, `message`, and `requestId` fields.
- **Why**: `src/lib/api.ts` reads `data.error` and `data.fieldErrors` directly; adding `success: false`, `code`, `message`, and `requestId` satisfies centralized structured error handling without breaking frontend error rendering.
- **Alternatives considered**: Changing error payload exclusively to `{ success: false, message, code, errors }` (would break `src/lib/api.ts` `data.error` parsing).
- **Impact**: Centralized `errorHandler` and `AppError` classes emit backward-compatible, structured error payloads.
- **Date**: 2026-12-04

## DEC-003
- **Decision**: Implement Mongoose/MongoDB models and repositories as the primary persistence layer (`MONGODB_URI`), paired with a repository-compatible JSON-file adapter (`data/reloop-db.json`) when `MONGODB_URI` is omitted in local development or offline tests.
- **Why**: PRD and Architecture mandate MongoDB (shared DB + shared schema with `tenantId`, compound indexes, atomic transactions). However, local environments without a running `mongod` instance (and offline CI/sandbox) still need to boot, develop, and run full integration tests cleanly. In `NODE_ENV=production`, `MONGODB_URI` is strictly required unless `ALLOW_JSON_STORE_IN_PROD=true` is explicitly set.
- **Alternatives considered**: Requiring a live MongoDB server for all local commands (blocks offline execution in sandboxed environments without `mongod`).
- **Impact**: Clean repository interface (`IDataStore` / domain repositories) guarantees identical business logic and invariants across MongoDB and JSON fallback.
- **Date**: 2026-12-04

## DEC-004
- **Decision**: Use HMAC-SHA256 signed Bearer tokens (`SESSION_SECRET`) with a persisted/in-memory revoked-session store (`RevokedToken` collection in MongoDB with TTL index, fallback set in JSON store) held in frontend memory (`memoryAuthToken`).
- **Why**: Matches the existing frontend `Authorization: Bearer <token>` contract (`src/lib/api.ts`), avoids CSRF cookie exposure, and persists token revocation across restarts when MongoDB is enabled.
- **Alternatives considered**: Switching to `HttpOnly` refresh cookies (would require modifying frontend auth token handling across `src/lib/api.ts` and all auth flows).
- **Impact**: Production requires explicit `SESSION_SECRET` (minimum 32 chars); development generates an ephemeral secret with a startup warning if unset.
- **Date**: 2026-12-04

## DEC-005
- **Decision**: Keep local filesystem storage (`data/uploads` and `data/private-ids`) behind an abstract `MediaStorage` adapter with magic-byte validation (`JPEG`/`PNG`/`WEBP`, max 5 MB) and short-lived HMAC-signed access tokens (120s) for private ID evidence.
- **Why**: No external object storage provider is selected in PRD Section 16; abstracting storage behind `utils/mediaStorage.ts` satisfies NFR-SEC-03 and NFR-PRIV-01 now while allowing seamless S3/GCS swap later.
- **Alternatives considered**: Coupling routes directly to `fs.writeFileSync` or embedding S3 SDK without approved credentials.
- **Impact**: Private ID images remain inaccessible via public `/api/uploads/*` URLs and every admin inspection is audited.
- **Date**: 2026-12-04

## DEC-006
- **Decision**: Enforce the "exactly one accepted buyer" and "dual handover confirmation" invariants via atomic conditional state transitions (MongoDB transactions + conditional `findOneAndUpdate` with `availability: 'Open', acceptedRequestId: null` / `Lock` mutex in JSON mode).
- **Why**: Guarantees zero race-condition double-acceptances even on standalone MongoDB instances or replica sets, returning `409 Conflict` to losing concurrent callers.
- **Alternatives considered**: Unconditional read-then-write (vulnerable to concurrent race conditions).
- **Impact**: Satisfies FR-LIST-07, FR-REQ-05, and NFR-REL-01.
- **Date**: 2026-12-04

## DEC-007
- **Decision**: Gate demo persona login (`/api/auth/demo-accounts` and `/api/auth/demo-login`) behind `ALLOW_DEMO_AUTH` (default `true` when `NODE_ENV !== 'production'`, `false` in production).
- **Why**: Preserves AI Studio pilot demo UX in development/staging while preventing unauthorized passwordless demo sign-in in production (PRD FR-DATA-02 & NFR-SEC-01).
- **Alternatives considered**: Leaving demo login unconditionally active in production or removing demo routes completely (which would break `AuthVerificationPage.tsx` demo switcher in dev).
- **Impact**: Clear separation between pilot demo mode and production authentication.
- **Date**: 2026-12-04

## DEC-008
- **Decision**: Run the outbox notification worker on a background timer (`outboxWorker.ts`) with idempotent `eventKey` deduplication and dead-letter handling (max 3 attempts), and also allow explicit flush for tests/status reads.
- **Why**: Decouples secondary notification delivery from core transactional mutations so notification failures never corrupt listing, request, or handover state (PRD Section 10).
- **Alternatives considered**: Synchronous notification insertion inside every route without retry/outbox tracking.
- **Impact**: Reliable async in-app notification delivery with zero duplicate logical notifications (FR-NOT-03).
- **Date**: 2026-12-04

# ReLoop — Project Context

## Project Name
ReLoop (Campus Student-to-Student Reuse Marketplace)

## Project Purpose
Verified, single-college campus marketplace enabling students to discover approved pre-owned items (Sell, Donate, Exchange, and 2–20 item Bundles) and coordinate physical campus handovers without in-app payments, shipping, or real-time chat.

## Target Users
- **Public Visitors**: Browse approved open listings and safety guidance.
- **Pending / Rejected Students**: Register, sign in, submit/resubmit college ID verification, inspect own status.
- **Verified Students**: Create listings/bundles, favorite items, submit type-matched requests, accept one buyer, coordinate and dual-confirm handovers, submit post-completion reviews, manage profile/dashboard/notifications, file reports.
- **Administrators**: Review student ID verification evidence, moderate listings/bundles/reviews, block/unblock students, resolve reports, manage categories, execute documented handover force-actions, inspect operational dashboards, handover ledger, and audit logs.

## Core Modules
1. Identity & Student Profile (`auth`, `profile`, `sellers`)
2. College / Tenant Configuration (`config`, `health`)
3. Student Verification (`verification`)
4. Listings, Bundles & Media Uploads (`listings`, `uploads`)
5. Discovery & Engagement (`listings` search/filter/sort/pagination, `favorites`)
6. Requests & Handover Lifecycle (`requests`, `handovers`)
7. Trust, Reviews, Reports & Notifications (`reviews`, `reports`, `notifications`, `outboxWorker`)
8. Admin Operations & Audit Governance (`admin`, `audit`)

## Technology Stack
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4 (`src/`)
- **Backend**: Node.js, Express.js, TypeScript (`backend/src/`)
- **Database**: MongoDB (via Mongoose) with shared-schema `tenantId` isolation; local JSON store adapter (`backend/data/reloop-db.json`) supported when `MONGODB_URI` is unset in local dev/test
- **Storage**: Local managed directories (`backend/data/uploads` for listing media, `backend/data/private-ids` for private student ID evidence) behind controlled API routes

## Backend Architecture
Modular monolith following:
`Route -> Middleware (Security Headers, Request ID, Tenant Context, Rate Limit, Auth, Validation) -> Controller -> Service -> Repository -> Database (MongoDB / JSON fallback)`
with centralized `errorHandler` and an async outbox worker for in-app notifications.

## Database
Shared MongoDB database & shared schema with mandatory `tenantId` on all tenant-scoped collections and compound indexes prefixed with `tenantId`. Atomic conditional updates / MongoDB transactions enforce the one-buyer rule and dual-confirmation invariants.

## Authentication Strategy
Stateless HMAC-SHA256 signed Bearer tokens held in frontend memory (`src/lib/api.ts`), backed by server-side revocation store, `crypto.scryptSync` password hashing with timing-safe comparison, and admin first-run claim or `ADMIN_PASSCODE` env credential.

## Authorization Strategy
Server-side RBAC (`public`, `student`, `admin`), verification status enforcement (`Verified` required to list/upload/request), authoritative `isBlocked` enforcement, and strict object-level ownership + tenant scoping.

## Important Integrations
- MongoDB (primary operational datastore)
- Local/managed filesystem storage for listing photos & private ID images
- First-party persisted analytics events (`AnalyticsEvent`)
- Excluded in MVP: payment gateways, shipping, email/OTP/SMS/push providers, external KYC, real-time chat.

## Current Implementation Status
- Existing AI Studio frontend (`src/`) and monolithic prototype (`server/routes.ts`, `server/store.ts`, `server/security.ts`) inspected.
- Refactoring into production-grade modular layered backend with MongoDB + repository pattern, validation, centralized error handling, tests, and documentation.

## Current Development Phase
Phase 1 — MVP Production Backend Implementation.

## Important Constraints
- Pilot tenant: `met-iom` (MET Institute of Management), resolved strictly server-side (`ACTIVE_TENANT_ID`).
- Frontend calls `/api/*` endpoints and expects `{ error, fieldErrors? }` on errors; backward compatibility with `src/` must be preserved.
- No hard deletion of users, listings, handovers, or audit history where traceability is required.
- Private ID images must never be exposed on public URLs.

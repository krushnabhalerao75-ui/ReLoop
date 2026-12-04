# ReLoop — Backend Implementation TODO

- [x] Inspect PRD, Architecture PDF, frontend API calls, and prototype server
- [x] Create `/docs` AI Context System
- [x] Install backend dependencies (`mongoose`, `helmet`, `cors`, `zod`)
- [x] Implement config, constants, utils, and centralized error handling
- [x] Implement security middlewares (headers, CORS, request context, rate limiting, auth, validation, idempotency)
- [x] Implement Mongoose models with `tenantId` compound/unique indexes
- [x] Implement repository layer (MongoDB + JSON fallback adapter + initial seed data)
- [x] Implement domain modules: Health/Config, Auth, Profile & Sellers, Verification & Uploads
- [x] Implement domain modules: Listings/Bundles, Discovery & Favorites
- [x] Implement domain modules: Requests (atomic one-buyer), Handovers (dual confirmation), Reviews
- [x] Implement domain modules: Dashboard, Notifications, Outbox Worker, Reports, Admin & Audit
- [x] Write unit & integration tests and verify typecheck + build + test pass
- [x] Verify live server startup (`server.ts` serving `/api/health` and Vite SPA)
- [x] Update `/docs` (`MEMORY.md`, `TODO.md`, `CHANGELOG.md`) and `README.md` with final verified status
- [ ] Run runtime verification against a live MongoDB cluster once `MONGODB_URI` is provisioned

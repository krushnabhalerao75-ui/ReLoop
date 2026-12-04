# ReLoop — API Contract

Base prefix: `/api` (per DEC-001, preserving AI Studio frontend compatibility).
All endpoints enforce server-resolved `tenantId` (`ACTIVE_TENANT_ID`, default `met-iom`).
Protected routes require `Authorization: Bearer <token>`.

## Health & Configuration
- `GET /api/health` — Public — Returns `{ status: 'ok', tenantId, dbDriver, outboxPending, outboxDeadLetter, timestamp }`.
- `GET /api/config` — Public — Returns `{ institute, tenantId, categories (active only), adminClaimed, hasEnvAdminPasscode }`.

## Authentication & Profile
- `GET /api/auth/demo-accounts` — Public (when `ALLOW_DEMO_AUTH=true`) — Returns `{ accounts: DemoAccountSummary[] }`.
- `POST /api/auth/register` — Public — Body `{ fullName, enrolmentNumber, email, programBatch?, password }` -> `201 { token, user }`. `400` fieldErrors, `409` duplicate email/enrolment.
- `POST /api/auth/login` — Public — Body `{ email, password }` -> `200 { token, user }`. `401` invalid credentials.
- `POST /api/auth/demo-login` — Public (when `ALLOW_DEMO_AUTH=true`) — Body `{ userId }` -> `200 { token, user }`. `403/404` if disabled or not demo student.
- `GET /api/auth/admin/status` — Public — Returns `{ tenantId, hasEnvPasscode, adminClaimed, needsClaim }`.
- `POST /api/auth/admin/claim` — Public (first-run only, when no `ADMIN_PASSCODE` and unclaimed) — Body `{ password }` -> `201 { token, admin }`. `403`/`409`.
- `POST /api/auth/admin/login` — Public — Body `{ password }` -> `200 { token, admin }`. `401`/`409`.
- `POST /api/auth/logout` — Public/Bearer — Revokes Bearer token -> `200 { ok: true }`.
- `GET /api/auth/me` — Optional Bearer — Returns `{ authenticated, role, user, unreadNotifications }`.
- `PATCH /api/profile` — Student — Body `{ preferredSpot?, bio? }` -> `200 { user }`.
- `GET /api/sellers/:id` — Public — Returns `{ seller, activeListings, reviews }`.

## Student Verification
- `GET /api/verification/status` — Student — Returns `{ verificationStatus, isBlocked, blockReason, latestSubmission }`.
- `POST /api/verification/submit` — Student (unblocked, not Verified) — Body `{ enrolmentNumber?, programBatch?, idCardImage }` -> `201 { user, submission }`.
- `GET /api/verification/my-evidence` — Student — Returns private ID image binary (`Cache-Control: private, no-store`).

## Media Uploads & Discovery
- `POST /api/uploads/listing-image` — Verified, unblocked Student — Body `{ image }` -> `201 { url }`.
- `GET /api/uploads/:filename` — Public — Returns listing image binary.
- `GET /api/listings` — Public — Query `{ q?, category?, type?, condition?, clearance?, sort?, minPrice?, maxPrice?, page?, limit? }` -> `200 { items, total, page, limit, totalPages, clearanceSpotlights, stats }`.
- `GET /api/listings/:id` — Public (Approved) / Owner / Admin — Returns `{ listing, seller, activeRequest, isFavorited }`.
- `POST /api/listings` — Verified, unblocked Student — Body `{ format?, type, title, description, category, condition, handoverSpot, isClearance?, priceInr?, swapFor?, bundleItems?, images }` -> `201 { listing }` (`moderationStatus: 'Pending'`).
- `PATCH /api/listings/:id` — Verified, unblocked Owner (not Committed/Completed/Removed) — Body `{ title?, description?, priceInr?, handoverSpot?, isClearance?, swapFor?, category?, condition?, bundleItems?, images? }` -> `200 { listing }` (returns to `'Pending'`).

## Favorites
- `GET /api/favorites` — Student — Returns `{ favoriteIds, items }`.
- `POST /api/favorites/:listingId` — Student — Returns `200 { favorited: true }`.
- `DELETE /api/favorites/:listingId` — Student — Returns `200 { favorited: false }`.

## Requests, Handovers & Reviews
- `POST /api/requests` — Verified, unblocked Student (non-owner) — Body `{ listingId, handoverSlot, swapOffer?, note? }` -> `201 { request }`. Supports `Idempotency-Key`.
- `POST /api/requests/:id/cancel` — Verified, unblocked Requester (Pending only) -> `200 { request }`.
- `POST /api/requests/:id/reject` — Verified, unblocked Seller (Pending only) — Body `{ reason? }` -> `200 { request }`.
- `POST /api/requests/:id/accept` — Verified, unblocked Seller (atomic one-buyer) -> `200 { request, handover, closedCount }`. `409` on concurrent/duplicate accept.
- `PATCH /api/handovers/:id` — Verified, unblocked Participant (active handover) — Body `{ campusLocation?, plannedWindow?, notes? }` -> `200 { handover }`.
- `POST /api/handovers/:id/confirm` — Verified, unblocked Participant -> `200 { handover }`. Dual confirmation sets `Completed`.
- `POST /api/handovers/:id/outcome` — Verified, unblocked Participant -> Body `{ outcome: 'Cancelled'|'Failed'|'NoShow', reason }` -> `200 { handover }`.
- `POST /api/reviews` — Verified, unblocked Participant (only after `Completed`) — Body `{ handoverId, rating, comment }` -> `201 { review }`.

## Dashboard, Notifications & Reports
- `GET /api/dashboard` — Student — Returns `{ user, myListings, favorites, sentRequests, receivedRequests, handovers, notifications, reviews, myReviewsGivenIds }`.
- `POST /api/notifications/read-all` — Student — Returns `200 { ok: true }`.
- `POST /api/notifications/:id/read` — Student — Returns `200 { ok: true }`.
- `POST /api/reports` — Student (unblocked) — Body `{ targetType, targetId, reasonCategory, details? }` -> `201 { report }`.

## Admin Operations
- `GET /api/admin/overview` — Admin — Query `{ includeDemo? }` -> `200 { stats, verifications, listings, students, reports, handovers, reviews, categories, auditLogs }`.
- `POST /api/admin/verifications/:id/evidence-link` — Admin -> `200 { url, expiresAt }`.
- `GET /api/admin/verifications/:id/evidence` — Admin Bearer OR `?sig=` short-lived token -> Private ID binary (`Cache-Control: private, no-store`).
- `POST /api/admin/verifications/:id/decision` — Admin — Body `{ decision: 'Verified'|'Rejected', reason? }` -> `200 { verification, user }`.
- `POST /api/admin/listings/:id/decision` — Admin — Body `{ decision: 'Approved'|'Rejected'|'Removed', reason? }` -> `200 { listing }`.
- `POST /api/admin/students/:id/block` — Admin — Body `{ isBlocked, reason }` -> `200 { student }`.
- `POST /api/admin/reports/:id/resolve` — Admin — Body `{ status: 'Resolved'|'Dismissed', resolutionNote, removeTargetListing? }` -> `200 { report }`.
- `POST /api/admin/handovers/:id/force-action` — Admin — Body `{ action: 'force_complete'|'reopen_listing', reason }` -> `200 { handover }`.
- `POST /api/admin/reviews/:id/moderate` — Admin — Body `{ isHidden, reason }` -> `200 { review }`.
- `POST /api/admin/categories` — Admin — Body `{ name }` -> `201 { category }`.
- `PATCH /api/admin/categories/:id` — Admin — Body `{ isActive?, name? }` -> `200 { category }`.

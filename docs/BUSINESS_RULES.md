# ReLoop — Business Rules

All business rules are enforced server-side in domain services and persistence layers.

## Identity, Verification & Access
- **BR-001 (Single Pilot Tenant)**: All requests operate within the server-resolved `tenantId` (`ACTIVE_TENANT_ID`, default `met-iom`). Client-supplied tenant IDs are ignored.
- **BR-002 (Verified Gate)**: Only users with `role === 'student'`, `verificationStatus === 'Verified'`, and `isBlocked === false` may upload listing images, create/edit listings or bundles, submit requests, accept/reject/cancel requests, confirm/update handovers, or submit reviews.
- **BR-003 (Block Authority)**: `isBlocked === true` immediately blocks protected student actions server-side. Approving verification for a blocked student does NOT unblock them.
- **BR-004 (Immutable Identity Fields)**: Students cannot self-edit `role`, `verificationStatus`, `isBlocked`, `tenantId`, or verified `enrolmentNumber`/`email` via profile updates.
- **BR-005 (Private Evidence Isolation)**: Student ID card images are stored outside public listing media and can only be viewed by the submitting student (`/api/verification/my-evidence`) or an authorized administrator (`/api/admin/verifications/:id/evidence`), with every admin view audited.

## Listings & Bundles
- **BR-006 (Mandatory Pre-Publication Moderation)**: Every newly created listing or bundle starts with `moderationStatus = 'Pending'` and is invisible in public discovery and search until an administrator sets `moderationStatus = 'Approved'`.
- **BR-007 (Edit Resubmission Policy)**: Editing an `Open` listing/bundle (not `Committed`, `Completed`, `Closed`, or `Removed`) transitions `moderationStatus` back to `'Pending'` so stale approvals cannot publish unreviewed edits.
- **BR-008 (Type-Specific Fields)**:
  - `Sell` requires `priceInr > 0` (up to ₹100,000).
  - `Donate` forces `priceInr = 0` and `swapFor = null`.
  - `Exchange` forces `priceInr = 0` and requires `swapFor` (min 2 chars).
- **BR-009 (Bundle Bounds)**: Listings with `format === 'bundle'` must contain between 2 and 20 non-empty item descriptions.
- **BR-010 (Graduation Clearance)**: `isClearance` is a discovery flag only; flagged listings obey identical moderation, request, and one-buyer rules.

## Requests & One-Buyer Invariant
- **BR-011 (Request Eligibility)**: Only `Approved` and `Open` listings/bundles can receive requests. Owners cannot request their own listings (no self-requests).
- **BR-012 (No Duplicate Active Requests)**: A student may have at most one active (`Pending` or `Accepted`) request per listing.
- **BR-013 (Requester Cancellation)**: Only the requester may cancel a request, and only while its status is `Pending`.
- **BR-014 (Exactly One Accepted Buyer)**: Only the listing owner may accept or reject `Pending` requests. Accepting one request atomically transitions the request to `Accepted`, the listing to `availability = 'Committed'` with `acceptedRequestId`, closes all competing `Pending` requests on that listing (`status = 'Closed'`), and creates one `Handover` (`Planned`). Concurrent acceptance attempts result in `409 Conflict`.

## Handover, Dual Confirmation & Reviews
- **BR-015 (Participant Boundary)**: Only the accepted buyer and seller may view/update handover details (`Planned`, `AwaitingBuyer`, `AwaitingSeller`) or report outcomes (`Cancelled`, `Failed`, `NoShow`).
- **BR-016 (Dual Confirmation)**: A single party's confirmation moves the handover to `AwaitingSeller` or `AwaitingBuyer`. Only when both `buyerConfirmedAt` and `sellerConfirmedAt` are set does the handover become `Completed` and the listing become `Completed`.
- **BR-017 (Handover Failure/Cancel)**: Recording `Cancelled`, `Failed`, or `NoShow` requires a reason (min 4 chars) and transitions the committed listing to `Closed` (only an admin `reopen_listing` force-action can reopen it).
- **BR-018 (Review Gating)**: Reviews may only be submitted by the handover's buyer or seller after `handover.status === 'Completed'`, with at most one review per participant per handover.

## Administration, Traceability & Metrics
- **BR-019 (No Hard Deletion)**: Users, verifications, listings, requests, handovers, reviews, reports, and audit logs are never hard-deleted through normal API paths; controlled state transitions (`Removed`, `Closed`, `isHidden`, `isActive: false`) preserve traceability.
- **BR-020 (Audited Sensitive Actions)**: All verification views/decisions, moderation decisions, student blocks/unblocks, request decisions, handover confirmations/outcomes/force-actions, review moderation, and category changes emit append-only `AuditLog` entries with actor, timestamp, state transition, and reason.
- **BR-021 (Truthful Metrics)**: Admin dashboard counts reconcile directly to persisted records; `isDemo` test records can be excluded (`includeDemo=false`) and are excluded from production analytics when `includeDemo=false`.

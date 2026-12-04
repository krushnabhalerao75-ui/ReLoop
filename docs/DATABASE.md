# ReLoop — Database Design

## Tenancy & Persistence Model
- **Primary Engine**: MongoDB via Mongoose (`MONGODB_URI`).
- **Local Fallback**: JSON-file repository (`data/reloop-db.json`) when `MONGODB_URI` is unset in non-production dev/test.
- **Isolation**: Shared DB, shared collections; every tenant-owned document carries `tenantId` (`String`, indexed). All compound indexes begin with `tenantId`.
- **Deletion Strategy**: No hard deletes on core traceable records (`users`, `verifications`, `listings`, `requests`, `handovers`, `reviews`, `reports`, `auditLogs`). State transitions (`Removed`, `Closed`, `Cancelled`, `isHidden`, `isActive: false`) preserve history.

## Collections & Key Indexes

1. **`tenantconfigs`** (`InstituteConfig` + `adminCredentialHash`)
   - `id` (unique tenantId, e.g. `met-iom`), `name`, `shortName`, `campusZones[]`, `adminCredentialHash`
2. **`users`**
   - `id`, `tenantId`, `fullName`, `enrolmentNumber`, `email`, `programBatch`, `role` (`student`|`admin`), `passwordHash`, `verificationStatus`, `isBlocked`, `blockReason`, `preferredSpot`, `bio`, `isDemo`, `createdAt`
   - Unique indexes: `{ tenantId: 1, id: 1 }`, `{ tenantId: 1, email: 1 }`, `{ tenantId: 1, enrolmentNumber: 1 }`
3. **`verifications`**
   - `id`, `tenantId`, `userId`, `studentName`, `enrolmentNumber`, `programBatch`, `email`, `status` (`Pending`|`Verified`|`Rejected`), `submittedAt`, `reviewedAt`, `reviewedBy`, `rejectionReason`, `hasIdImage`, `idImageFilename`, `isDemo`
   - Indexes: `{ tenantId: 1, userId: 1, submittedAt: -1 }`, `{ tenantId: 1, status: 1 }`
4. **`categories`**
   - `id`, `tenantId`, `name`, `slug`, `isActive`, `createdAt`
   - Unique indexes: `{ tenantId: 1, id: 1 }`, `{ tenantId: 1, slug: 1 }`
5. **`listings`** (covers single items and 2–20 item bundles via `format`)
   - `id`, `tenantId`, `code`, `ownerId`, `ownerName`, `ownerBatch`, `ownerVerified`, `ownerRating`, `ownerCompletedCount`, `title`, `description`, `format` (`single`|`bundle`), `type` (`Sell`|`Donate`|`Exchange`), `priceInr`, `swapFor`, `category`, `condition`, `handoverSpot`, `images[]`, `bundleItems[]`, `isClearance`, `moderationStatus`, `moderationReason`, `moderatedBy`, `moderatedAt`, `availability` (`Open`|`Committed`|`Completed`|`Closed`), `acceptedRequestId`, `isDemo`, `createdAt`, `updatedAt`, `approvedAt`
   - Indexes:
     - `{ tenantId: 1, id: 1 }` (unique)
     - `{ tenantId: 1, moderationStatus: 1, availability: 1, isClearance: 1, approvedAt: -1 }` (discovery)
     - `{ tenantId: 1, ownerId: 1, createdAt: -1 }`
     - Text index on `title`, `description`, `category`, `bundleItems`
6. **`favorites`**
   - `id`, `tenantId`, `userId`, `listingId`, `createdAt`
   - Unique index: `{ tenantId: 1, userId: 1, listingId: 1 }`
7. **`requests`**
   - `id`, `tenantId`, `listingId`, `listingTitle`, `listingCode`, `listingType`, `listingFormat`, `listingPriceInr`, `listingImage`, `sellerId`, `sellerName`, `requesterId`, `requesterName`, `requesterBatch`, `requesterVerified`, `handoverSlot`, `swapOffer`, `note`, `status` (`Pending`|`Accepted`|`Rejected`|`Cancelled`|`Closed`), `decisionReason`, `isDemo`, `createdAt`, `updatedAt`
   - Indexes:
     - `{ tenantId: 1, listingId: 1, status: 1 }`
     - `{ tenantId: 1, requesterId: 1, createdAt: -1 }`
     - `{ tenantId: 1, sellerId: 1, createdAt: -1 }`
     - Partial unique index: `{ tenantId: 1, listingId: 1, requesterId: 1 }` where `status in ['Pending', 'Accepted']` (prevents duplicate active requests at DB level)
     - Partial unique index: `{ tenantId: 1, listingId: 1 }` where `status === 'Accepted'` (one-buyer persistence safeguard!)
8. **`handovers`**
   - `id`, `tenantId`, `code`, `requestId` (unique per tenant), `listingId`, `listingTitle`, `listingType`, `listingPriceInr`, `listingImage`, `buyerId`, `buyerName`, `sellerId`, `sellerName`, `campusLocation`, `plannedWindow`, `notes`, `status`, `buyerConfirmedAt`, `sellerConfirmedAt`, `outcomeReason`, `adminForceReason`, `isDemo`, `createdAt`, `completedAt`, `updatedAt`
   - Indexes: `{ tenantId: 1, requestId: 1 }` (unique), `{ tenantId: 1, buyerId: 1 }`, `{ tenantId: 1, sellerId: 1 }`
9. **`reviews`**
   - `id`, `tenantId`, `handoverId`, `listingId`, `listingTitle`, `reviewerId`, `reviewerName`, `targetUserId`, `targetUserName`, `rating`, `comment`, `isHidden`, `moderationReason`, `moderatedBy`, `isDemo`, `createdAt`
   - Unique index: `{ tenantId: 1, handoverId: 1, reviewerId: 1 }`
10. **`reports`**
    - `id`, `tenantId`, `targetType`, `targetId`, `targetLabel`, `reporterId`, `reporterName`, `reasonCategory`, `details`, `status`, `resolutionNote`, `resolvedBy`, `resolvedAt`, `isDemo`, `createdAt`
    - Index: `{ tenantId: 1, status: 1, createdAt: -1 }`
11. **`notifications`**
    - `id`, `tenantId`, `userId`, `eventKey`, `type`, `title`, `body`, `linkTab`, `linkId`, `isRead`, `createdAt`
    - Unique index: `{ tenantId: 1, userId: 1, eventKey: 1 }` (idempotent delivery)
12. **`outboxevents`**
    - `id`, `tenantId`, `eventType`, `eventKey`, `payload`, `status` (`Pending`|`Processed`|`DeadLetter`), `attempts`, `lastError`, `createdAt`, `processedAt`
    - Index: `{ tenantId: 1, status: 1, createdAt: 1 }`
13. **`auditlogs`** (append-only)
    - `id`, `tenantId`, `requestId`, `actorId`, `actorName`, `actorRole`, `action`, `targetType`, `targetId`, `previousState`, `newState`, `reason`, `timestamp`
    - Index: `{ tenantId: 1, timestamp: -1 }`
14. **`analyticsevents`**
    - `id`, `tenantId`, `eventName`, `userId`, `properties`, `isDemo`, `timestamp`
    - Index: `{ tenantId: 1, eventName: 1, timestamp: -1 }`
15. **`revokedtokens`** / **`idempotencyrecords`**
    - `revokedtokens`: `sid` (unique), `exp` (TTL index for automatic cleanup)
    - `idempotencyrecords`: `{ tenantId, actorId, method, path, key }` (unique), `statusCode`, `responseBody`, `expiresAt` (TTL index)

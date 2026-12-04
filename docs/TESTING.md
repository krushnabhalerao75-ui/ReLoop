# ReLoop — Testing Strategy

## Test Runner & Structure
Using Node.js built-in test runner (`node:test` + `node:assert/strict` via `tsx --test`) so tests execute deterministically without external test-framework bloat or network access.

```text
tests/
├── unit/          # Security helpers, validators, state transitions, error formatting
├── integration/   # Full HTTP API tests against Express app + isolated temp store
└── fixtures/      # Test image payloads & helper factories
```

## Priority Test Coverage
1. **Authentication & Session Security**:
   - Password hashing & timing-safe verification
   - Registration validation, duplicate email/enrolment `409`
   - Login, logout token revocation (`401` on reuse), admin claim & login
2. **Authorization & Tenant Isolation Matrix**:
   - Public, unverified/pending, rejected, blocked, verified student, and admin actors
   - Private ID evidence isolation (public/other student denied, submitting student & admin allowed)
   - Client-supplied `tenantId` ignored
3. **Moderation & Discovery Gate**:
   - New listings & bundles stay `Pending` and invisible in `GET /api/listings` and `GET /api/listings/:id`
   - Edits to approved listings return them to `Pending`
   - Bundle bounds (<2 or >20 items rejected)
4. **Requests & Concurrent One-Buyer Acceptance**:
   - Self-request and duplicate active request rejected
   - Concurrent `POST /api/requests/:id/accept` calls allow exactly 1 winner (`200`) and return `409` to the loser while closing competing requests
5. **Handover Dual Confirmation & Review Gating**:
   - Single confirmation moves to `AwaitingSeller` / `AwaitingBuyer` without completing
   - Reviews rejected (`403`) before dual-confirmed `Completed`, accepted after `Completed`, duplicate review rejected (`409`)
6. **Admin Operations, Outbox & Audit Trail**:
   - Dashboard reconciliation (`includeDemo=false` excludes demo records)
   - Verification decision, listing moderation, student block authority, handover force-action, audit logs, outbox notification delivery & idempotent duplicate suppression.

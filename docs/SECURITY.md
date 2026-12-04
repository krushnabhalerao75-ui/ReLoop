# ReLoop — Security Specification

## 1. Authentication & Credentials
- Passwords hashed with `crypto.scryptSync` + per-user 16-byte random salt (`salt:derivedKey`), verified with `crypto.timingSafeEqual`. Passwords are never stored or logged in plaintext.
- Admin credentials verified either via `ADMIN_PASSCODE` environment secret (SHA-256 timing-safe comparison) or first-run claimed scrypt hash (`adminCredentialHash`).
- Session Bearer tokens use HMAC-SHA256 (`base64url(payload).sig`) signed with `SESSION_SECRET`, 12-hour TTL, `tenantId` binding, and `sid` revocation check (`RevokedToken` store).
- Demo quick-login (`isDemo === true`) is disabled in production by default (`ALLOW_DEMO_AUTH=false` when `NODE_ENV=production`) and never usable for non-demo or admin accounts.

## 2. Authorization & Tenant Isolation
- `requestContext` middleware sets `req.tenantId = getTrustedTenantId()` from server config; client-supplied `tenantId` in headers, query, or body is ignored.
- Every repository query filters by `tenantId`.
- `requireAuth`, `requireVerifiedStudent`, `requireStudent`, and `requireAdmin` enforce role, `verificationStatus === 'Verified'`, and `!isBlocked` server-side on every protected endpoint.
- Object-level ownership checks verify `listing.ownerId`, `request.requesterId`/`sellerId`, `handover.buyerId`/`sellerId`, and `notification.userId` against `req.auth.uid`.

## 3. Input Validation & Injection Prevention
- All request payloads validated via Zod schemas (`validators/`), stripping/rejecting unexpected types, enforcing lengths/ranges/enums, and returning field-level validation errors.
- String sanitization trims inputs and enforces max lengths.
- Mongoose parameterized queries + `sanitizeFilter` / strict schema types prevent NoSQL operator injection (`$where`, `$ne`, etc. rejected by Zod string validation).

## 4. File Upload & Private Evidence Security
- Listing images and student ID cards accept only base64 data URLs whose decoded magic bytes match `image/jpeg`, `image/png`, or `image/webp` and size <= 5 MB.
- Filenames are server-generated (`crypto.randomUUID()` / safe IDs) and resolved via `safeResolveInside(baseDir, filename)` to prevent path traversal (`..`, `/`, `\`).
- Private ID evidence (`data/private-ids`) is served only via authenticated `/api/verification/my-evidence` or admin `/api/admin/verifications/:id/evidence` (Bearer admin auth or 120s HMAC-signed `?sig=` token) with `Cache-Control: private, no-store`.

## 5. Web Security & Rate Limiting
- `helmet` security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `X-Frame-Options: DENY`).
- Configurable `cors` allowlist (`APP_URL` / localhost in dev).
- Sliding/fixed-window rate limiting per `tenantId + ip + route` with bounded memory cleanup to prevent unbounded Map growth; stricter limits on auth, upload, verification, and mutation routes.
- `app.disable('x-powered-by')` and JSON body size limit (`8mb`).

## 6. Secrets & Data Leakage Prevention
- `passwordHash`, `adminCredentialHash`, `SESSION_SECRET`, `ADMIN_PASSCODE`, `MONGODB_URI`, and `idImageFilename` are never serialized in API responses or logs.
- Production error handler suppresses internal stack traces and unexpected exception messages.

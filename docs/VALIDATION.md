# ReLoop — Validation Specification

All untrusted request inputs (body, query, params) are validated via Zod schemas in `server/validators/` using `validate()` middleware before reaching controllers.

## Core Validation Rules
- **Registration**:
  - `fullName`: trimmed string, 2–80 chars
  - `enrolmentNumber`: trimmed uppercase string matching `/^[A-Z0-9-]{6,32}$/`
  - `email`: trimmed lowercase valid email, max 120 chars
  - `programBatch`: optional string, max 60 chars (defaults to `'MBA Batch 2026–2028'`)
  - `password`: string, min 8 chars, max 128 chars
- **Login / Admin Claim**:
  - `email`: valid non-empty string; `password`: min 1 char (login) or min 8 chars (claim)
- **Verification Submit**:
  - `enrolmentNumber`: optional override matching `/^[A-Z0-9-]{6,32}$/`
  - `programBatch`: optional string, max 60 chars
  - `idCardImage`: valid base64 data URL (`image/jpeg`, `image/png`, `image/webp`) with verified magic bytes and decoded size <= 5 MB
- **Profile Update**:
  - `preferredSpot`: optional string, must exist in institute `campusZones`
  - `bio`: optional string, max 240 chars
- **Listing / Bundle Create & Edit**:
  - `format`: `'single' | 'bundle'`
  - `type`: `'Sell' | 'Donate' | 'Exchange'`
  - `title`: trimmed string, 3–100 chars
  - `description`: trimmed string, 10–1200 chars
  - `condition`: `'Like New' | 'Good' | 'Fair'`
  - `priceInr`: required integer/number > 0 and <= 100000 when `type === 'Sell'`; forced `0` otherwise
  - `swapFor`: required string (2–160 chars) when `type === 'Exchange'`; `null` otherwise
  - `bundleItems`: 2–20 non-empty strings (each <= 120 chars) when `format === 'bundle'`
  - `images`: 1–5 valid HTTP/HTTPS or `/api/uploads/*` URLs
- **Discovery Query (`GET /api/listings`)**:
  - `minPrice`, `maxPrice`: finite non-negative numbers; cross-field check `minPrice <= maxPrice`
  - `page`: integer >= 1; `limit`: integer 1..24
  - `sort`: `'newest' | 'price-asc' | 'price-desc'`
- **Requests**:
  - `listingId`: non-empty string <= 50 chars
  - `handoverSlot`: non-empty string, 2–100 chars
  - `swapOffer`: required (2–160 chars) if target listing is `Exchange`
  - `note`: optional string <= 400 chars
- **Handovers & Outcomes**:
  - `campusLocation`: must exist in institute `campusZones`
  - `plannedWindow`: 1–100 chars; `notes`: <= 400 chars
  - `outcome`: `'Cancelled' | 'Failed' | 'NoShow'` with `reason` 4–300 chars
- **Reviews**:
  - `handoverId`: non-empty string; `rating`: integer 1–5; `comment`: 3–500 chars
- **Reports & Admin Actions**:
  - `targetType`: `'listing' | 'user' | 'review'`; `reasonCategory`: 2–80 chars; `details`: <= 500 chars
  - Admin rejection/removal/block/report-resolve/review-moderate reasons: min 4 chars (force-action: min 5 chars).

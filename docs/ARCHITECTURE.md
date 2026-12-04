# ReLoop — System Architecture

Derived from [ReLoop_Production_SaaS_Architecture_65f17028.pdf](file:///c:/Users/KRUSHNA%20BHALERAO/Downloads/zip/public/assets/aistudio/ReLoop_Production_SaaS_Architecture_65f17028.pdf).

## High-Level Topology
One deployable **Node.js / Express Modular Monolith** serving both the REST API (`/api/*`) and the React 19 SPA (`dist/` in production, Vite middleware in development).

```text
React SPA (Student / Public Web + Admin Console)
   │  HTTPS / REST + Bearer Token (in-memory)
   ▼
Express API Gateway & Security Pipeline
   ├── Security Headers (Helmet + custom headers) & CORS
   ├── Request Context (Correlation X-Request-Id, Server-resolved tenantId)
   ├── Rate Limiter (per tenant + IP + route)
   ├── JSON Body Parser (8 MB limit for base64 image payloads)
   ├── Auth & RBAC Middleware (Bearer token verification, role/verified/blocked checks)
   └── Input Validation (Zod schemas)
   │
   ▼
Controllers (thin HTTP mapping)
   │
   ▼
Domain Services (business rules, state machines, invariants, audit, analytics, outbox enqueue)
   │
   ▼
Repositories (mandatory tenantId scoping on every read/write)
   ├── MongoDB / Mongoose Repositories (primary production store, transactions + compound indexes)
   └── JSON Store Adapter (local dev/test fallback when MONGODB_URI is unset)
   │
   ▼
Infrastructure Adapters
   ├── File Media Adapter (data/uploads public listing media vs data/private-ids private evidence)
   └── Outbox Worker (async in-app notification delivery, retries up to 3, DeadLetter handling)
```

## Domain Module Boundaries
1. **Identity & Student Profile** (`auth`, `profile`, `sellers`)
2. **College / Tenant Configuration** (`config`, `health`)
3. **Student Verification** (`verification`) — private ID storage + admin evidence signed access
4. **Listings & Bundles** (`listings`, `uploads`) — Sell/Donate/Exchange + 2–20 item bundles + mandatory moderation
5. **Discovery & Engagement** (`listings` browse/detail, `favorites`) — keyword search, filters, sorting, pagination
6. **Requests & Handover** (`requests`, `handovers`) — atomic one-buyer acceptance + dual confirmation
7. **Trust & Notifications** (`reviews`, `reports`, `notifications`, `outboxWorker`)
8. **Admin & Reporting** (`admin`) — persisted metric reconciliation, queues, category management, force-actions
9. **Audit & Governance** (`audit`, `analytics`) — append-only audit trail + authoritative server-side funnel events

## Tenant Isolation Boundary
- **Hard Rule**: Clients never select or override `tenantId`. `requestContext` middleware resolves `ACTIVE_TENANT_ID` (default `met-iom`) from server environment config.
- Every tenant-owned document stores `tenantId`. Every repository query, update, and uniqueness constraint is scoped by `tenantId`.
- All MongoDB compound indexes begin with `tenantId`.

## External Boundary (MVP Exclusions)
No payment gateways, wallets, escrow, shipping/logistics, email/OTP/SMS/push providers, external KYC/SSO, or real-time chat exist in MVP.

# ReLoop — Campus Student-to-Student Reuse Marketplace

ReLoop is a verified, single-college campus marketplace (MET Institute of Management pilot) built on the MERN modular monolith stack. Students discover approved pre-owned listings and 2–20 item bundles (`Sell`, `Donate`, `Exchange`) and coordinate physical campus handovers with atomic one-buyer acceptance and dual completion confirmation.

## Tech Stack
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4 (`src/`)
- **Backend**: Node.js, Express.js, TypeScript (`server.ts`, `server/`)
- **Persistence**: MongoDB via Mongoose (`MONGODB_URI`) with `tenantId` scoping & compound indexes; automatic JSON-file repository fallback (`data/reloop-db.json`) in local dev/test when `MONGODB_URI` is unset
- **Validation & Security**: Zod, Helmet, CORS, scrypt password hashing, HMAC-SHA256 Bearer tokens, magic-byte upload validation, centralized error handling, append-only audit logs, and outbox notifications

## Requirements
- Node.js >= 20
- MongoDB (required for production; optional for local development/testing)

## Environment Setup
1. Copy `.env.example` to `.env`.
2. Configure `MONGODB_URI`, `SESSION_SECRET` (>= 32 chars in production), `ACTIVE_TENANT_ID` (default `met-iom`), and optional `ADMIN_PASSCODE`.

## Installation & Running Locally
```bash
npm install
npm run dev
```
Server runs on `http://localhost:3000` (Express API + Vite HMR middleware).

## Testing & Verification
```bash
npm run lint
npm test
npm run build
```

## Project Structure
- `server.ts` — Application entrypoint & lifecycle
- `server/` — Modular layered backend (`config/`, `constants/`, `utils/`, `middlewares/`, `validators/`, `models/`, `repositories/`, `services/`, `controllers/`, `routes/`, `jobs/`, `app.ts`)
- `src/` — React frontend
- `tests/` — Unit & integration tests (`tests/unit/`, `tests/integration/`, `tests/fixtures/`)
- `docs/` — Architecture, API contract, database design, security, business rules, decisions, and operations docs (start with [CONTEXT.md](file:///c:/Users/KRUSHNA%20BHALERAO/Downloads/zip/docs/CONTEXT.md) and [API_CONTRACT.md](file:///c:/Users/KRUSHNA%20BHALERAO/Downloads/zip/docs/API_CONTRACT.md))

## Deployment
Build the frontend with `npm run build` and start in production mode (`NODE_ENV=production`) with `npm start` behind an HTTPS reverse proxy / load balancer. See [DEPLOYMENT.md](file:///c:/Users/KRUSHNA%20BHALERAO/Downloads/zip/docs/DEPLOYMENT.md).

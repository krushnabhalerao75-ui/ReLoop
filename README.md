# ReLoop — Campus Student-to-Student Reuse Marketplace

ReLoop is a verified, single-college campus marketplace (MET Institute of Management pilot) with a React frontend at the repository root and a standalone modular Express + TypeScript + MongoDB backend in `backend/`.

## Tech Stack
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4 (`src/`)
- **Backend**: Node.js, Express.js, TypeScript (`backend/src/`)
- **Persistence**: MongoDB via Mongoose (`MONGODB_URI`) with `tenantId` scoping & compound indexes; automatic JSON-file repository fallback (`backend/data/reloop-db.json`) in local dev/test when `MONGODB_URI` is unset
- **Validation & Security**: Zod, Helmet, CORS, scrypt password hashing, HMAC-SHA256 Bearer tokens, magic-byte upload validation, centralized error handling, append-only audit logs, and outbox notifications

## Project Structure
- `src/` — React frontend (Vite dev server on `http://localhost:5173` proxies `/api` to `http://localhost:3000`)
- `backend/` — Standalone modular backend (`src/config/`, `src/constants/`, `src/utils/`, `src/middlewares/`, `src/validators/`, `src/models/`, `src/repositories/`, `src/services/`, `src/controllers/`, `src/routes/`, `src/jobs/`, `tests/`)
- `docs/` — Persistent AI Context System ([CONTEXT.md](file:///c:/Users/KRUSHNA%20BHALERAO/Downloads/zip/docs/CONTEXT.md), [API_CONTRACT.md](file:///c:/Users/KRUSHNA%20BHALERAO/Downloads/zip/docs/API_CONTRACT.md), [MEMORY.md](file:///c:/Users/KRUSHNA%20BHALERAO/Downloads/zip/docs/MEMORY.md))

## Running Locally
1. Install frontend and backend dependencies:
   ```bash
   npm install
   npm --prefix backend install
   ```
2. Copy `backend/.env.example` to `backend/.env` and configure variables (`MONGODB_URI`, `SESSION_SECRET`, `ACTIVE_TENANT_ID`).
3. Start the backend API (`http://localhost:3000`):
   ```bash
   npm run dev:backend
   ```
4. In a second terminal, start the frontend (`http://localhost:5173`):
   ```bash
   npm run dev
   ```

## Testing & Verification
```bash
npm run lint
npm run lint:backend
npm test
npm run build
```

# ReLoop — Deployment & Operations

## Environment Variables
See [.env.example](file:///c:/Users/KRUSHNA%20BHALERAO/Downloads/zip/.env.example).
- `NODE_ENV`: `development` | `production` | `test`
- `PORT`: HTTP server port (default `3000`)
- `ACTIVE_TENANT_ID`: Server-enforced pilot tenant ID (default `met-iom`)
- `MONGODB_URI`: MongoDB connection string (required in production unless `ALLOW_JSON_STORE_IN_PROD=true`)
- `SESSION_SECRET`: HMAC signing key for Bearer session & evidence tokens (required in production, >= 32 chars)
- `ADMIN_PASSCODE`: Optional preset admin passcode; if unset, first-run UI claim sets hashed credential
- `ALLOW_DEMO_AUTH`: `true` in dev/test; defaults to `false` in production
- `CORS_ORIGINS`: Comma-separated allowed origins (defaults to `APP_URL` / localhost in dev)
- `GEMINI_API_KEY`: Optional AI Studio runtime variable
- `APP_URL`: Deployed public origin URL

## Commands
- Install dependencies: `npm install`
- Development server (Express + Vite HMR): `npm run dev`
- Build frontend bundle: `npm run build`
- Type-check: `npm run lint`
- Run test suite: `npm test`
- Start production server: `npm start`

## Deployment Architecture
- Single Node.js/Express container behind HTTPS load balancer / reverse proxy (`app.set('trust proxy', true)`).
- Managed MongoDB cluster with automated backups & point-in-time recovery.
- Persistent volume or managed object storage for `data/uploads` and `data/private-ids`.

## Health Checks & Observability
- `GET /api/health`: verifies server readiness, active tenant, database connectivity, and outbox queue depth.
- Structured JSON request logs with `ts`, `requestId`, `tenantId`, `method`, `path`, `status`, `durationMs` (zero passwords, tokens, or ID evidence logged).

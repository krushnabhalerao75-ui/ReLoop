# ReLoop — Error Handling Standard

## Centralized Error Pipeline
All synchronous and asynchronous route errors flow through `asyncHandler` into a single `errorHandler` middleware (`server/middlewares/errorHandler.ts`). Controllers never construct ad-hoc 500 error shapes.

## Standard Error Response Format
To maintain full compatibility with `src/lib/api.ts` (`data.error`, `data.fieldErrors`) while providing structured machine-readable error metadata:

```json
{
  "success": false,
  "error": "Please fix the highlighted fields.",
  "message": "Please fix the highlighted fields.",
  "code": "VALIDATION_ERROR",
  "fieldErrors": {
    "email": "Enter a valid college email address."
  },
  "errors": [
    { "field": "email", "message": "Enter a valid college email address." }
  ],
  "requestId": "req-uuid"
}
```

## Standard Error Codes & HTTP Statuses
| Code | HTTP Status | Usage |
|---|---|---|
| `VALIDATION_ERROR` | `400` | Invalid body/query/params, malformed JSON, invalid image bytes |
| `UNAUTHORIZED` | `401` | Missing, expired, revoked, or invalid Bearer/evidence token, bad credentials |
| `FORBIDDEN` | `403` | Wrong role, unverified/rejected student, blocked account, non-owner access |
| `NOT_FOUND` | `404` | Resource missing in active tenant or non-approved listing hidden from public |
| `CONFLICT` | `409` | Duplicate email/enrolment, duplicate active request, concurrent accept race, invalid state transition |
| `RATE_LIMITED` | `429` | Per-route rate limit exceeded |
| `INTERNAL_ERROR` | `500` | Unhandled server error (generic message in production; no stack trace) |

## Production Safety Rules
- Malformed JSON (`SyntaxError` from `express.json`) returns `400 VALIDATION_ERROR`.
- Payload too large (`entity.too.large`) returns `413` with clean JSON error.
- Unknown `/api/*` routes return `404 NOT_FOUND`.
- Stack traces and database/driver internals are logged server-side with `requestId` and `tenantId` but never sent to clients in production.

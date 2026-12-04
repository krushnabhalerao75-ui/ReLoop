import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.ts';
import { logger } from '../config/logger.ts';
import { ERROR_CODES } from '../constants/errorCodes.ts';
import { AppError } from '../utils/appError.ts';
import type { RequestWithContext } from './requestContext.ts';

export function notFoundApiHandler(req: Request, res: Response): void {
  const ctxReq = req as RequestWithContext;
  res.status(404).json({
    success: false,
    error: 'API endpoint not found.',
    message: 'API endpoint not found.',
    code: ERROR_CODES.NOT_FOUND,
    requestId: ctxReq.requestId,
  });
}

export function errorHandlerMiddleware(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const ctxReq = req as RequestWithContext;
  const requestId = ctxReq.requestId;
  const tenantId = ctxReq.tenantId || env.activeTenantId;

  if (err instanceof AppError) {
    const errorsList = err.fieldErrors
      ? Object.entries(err.fieldErrors).map(([field, message]) => ({ field, message }))
      : [];
    const payload: Record<string, unknown> = {
      success: false,
      error: err.message,
      message: err.message,
      code: err.code,
      requestId,
    };
    if (err.fieldErrors && Object.keys(err.fieldErrors).length > 0) {
      payload.fieldErrors = err.fieldErrors;
      payload.errors = errorsList;
    }
    if (err.details && typeof err.details === 'object') {
      Object.assign(payload, err.details);
    }
    res.status(err.status).json(payload);
    return;
  }

  if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.parse.failed') {
    res.status(400).json({
      success: false,
      error: 'Malformed JSON request body.',
      message: 'Malformed JSON request body.',
      code: ERROR_CODES.VALIDATION_ERROR,
      requestId,
    });
    return;
  }

  if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.too.large') {
    res.status(413).json({
      success: false,
      error: 'Request payload exceeds the 8 MB limit.',
      message: 'Request payload exceeds the 8 MB limit.',
      code: ERROR_CODES.PAYLOAD_TOO_LARGE,
      requestId,
    });
    return;
  }

  logger.error('unhandled_api_error', {
    requestId,
    tenantId,
    method: req.method,
    path: req.path,
    errorName: err instanceof Error ? err.name : 'UnknownError',
    errorMessage: err instanceof Error ? err.message : String(err),
  });

  const safeMsg =
    env.nodeEnv === 'production'
      ? 'An unexpected server error occurred. Please try again.'
      : err instanceof Error
        ? err.message
        : 'An unexpected server error occurred.';

  res.status(500).json({
    success: false,
    error: safeMsg,
    message: safeMsg,
    code: ERROR_CODES.INTERNAL_ERROR,
    requestId,
  });
}

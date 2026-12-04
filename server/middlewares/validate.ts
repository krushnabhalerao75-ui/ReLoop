import type { NextFunction, Request, Response } from 'express';
import type { z } from 'zod';
import { ValidationError } from '../utils/appError.ts';
import type { RequestWithContext } from './requestContext.ts';

function formatZodIssues(issues: Array<{ path: (string | number)[]; message: string }>): {
  message: string;
  fieldErrors: Record<string, string>;
} {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) {
    const field = issue.path.length > 0 ? String(issue.path[0]) : '_form';
    if (!fieldErrors[field]) {
      fieldErrors[field] = issue.message;
    }
  }
  const firstMsg = issues[0]?.message || 'Please fix the highlighted fields.';
  return {
    message: Object.keys(fieldErrors).length > 1 ? 'Please fix the highlighted fields.' : firstMsg,
    fieldErrors,
  };
}

export function validateBody<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const { message, fieldErrors } = formatZodIssues(parsed.error.issues);
      next(new ValidationError(message, fieldErrors));
      return;
    }
    req.body = parsed.data;
    next();
  };
}

export function validateQuery<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.query ?? {});
    if (!parsed.success) {
      const { message, fieldErrors } = formatZodIssues(parsed.error.issues);
      next(new ValidationError(message, fieldErrors));
      return;
    }
    (req as RequestWithContext).validatedQuery = parsed.data;
    next();
  };
}

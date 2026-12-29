import type { ErrorRequestHandler, RequestHandler } from 'express';
import { z, ZodError } from 'zod';
import { AppError } from '../errors.js';

z.config(z.locales.pt());

export const routeNotFound: RequestHandler = (_req, _res, next) =>
  next(new AppError(404, 'not_found', 'Rota não encontrada.'));

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof ZodError) {
    const details = error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message }));
    return new AppError(422, 'validation_error', 'Confira os dados enviados.', details);
  }
  const type = (error as { type?: string }).type;
  if (type === 'entity.parse.failed') return new AppError(400, 'invalid_json', 'O corpo não é um JSON válido.');
  if (type === 'entity.too.large') return new AppError(413, 'payload_too_large', 'O corpo é grande demais.');
  return new AppError(500, 'internal_error', 'Algo deu errado do nosso lado. Tente novamente.');
}

export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  const appError = toAppError(error);
  if (appError.status === 500) req.log.error({ err: error }, 'unhandled error');
  const { status, code, message, details } = appError;
  res.status(status).json({ error: { code, message, details } });
};

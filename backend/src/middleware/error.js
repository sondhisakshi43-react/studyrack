import { env, isProd } from '../config/env.js';
import { AppError } from '../utils/errors.js';

export function notFoundHandler(req, _res, next) {
  next(new AppError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  let status = err.status || 500;
  let message = err.message || 'Something went wrong';

  if (err.name === 'ValidationError') status = 400;
  if (err.name === 'CastError') {
    status = 404;
    message = 'Resource not found';
  }
  if (err.code === 11000) {
    status = 409;
    message = 'That value is already in use';
  }
  if (err.type === 'entity.too.large') {
    status = 413;
    message = 'Request body too large';
  }
  // Upstream AI provider failures should not leak provider internals
  if (err.name?.startsWith('AI_') && status === 500) {
    status = 502;
    message = 'The AI service failed to respond. Please try again.';
  }

  if (status >= 500 && env.NODE_ENV !== 'test') console.error(err);
  res.status(status).json({
    error: status >= 500 && isProd ? 'Internal server error' : message,
    ...(err.details ? { details: err.details } : {}),
  });
}

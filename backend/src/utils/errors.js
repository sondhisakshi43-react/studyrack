import mongoose from 'mongoose';

export class AppError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const notFound = (what = 'Resource') => new AppError(404, `${what} not found`);

/** Validates a route param is an ObjectId before it ever reaches a query. */
export function assertObjectId(id, what = 'Resource') {
  if (!mongoose.isValidObjectId(id)) throw notFound(what);
}

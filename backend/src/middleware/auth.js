import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/errors.js';

export function signToken(userId) {
  return jwt.sign({ sub: userId.toString() }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN });
}

/**
 * Protects API routes. Every downstream query is scoped with req.user._id,
 * which is the only source of identity (never a userId from the body/query).
 */
export async function requireAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new AppError(401, 'Authentication required');

  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET);
  } catch {
    throw new AppError(401, 'Session expired or invalid. Please log in again.');
  }

  const user = await User.findById(payload.sub);
  if (!user) throw new AppError(401, 'Account no longer exists');
  req.user = user;
  next();
}

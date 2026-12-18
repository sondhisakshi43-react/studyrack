import { AppError } from './errors.js';

/**
 * Study tasks are day-granular. We store them at 12:00 UTC so the calendar
 * day is the same in every timezone from UTC-11 to UTC+11 (incl. IST).
 */
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function fromDateString(s) {
  const d = DATE_RE.test(s) ? new Date(`${s}T12:00:00.000Z`) : null;
  if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) {
    throw new AppError(400, `Invalid date "${s}" — use a real date in YYYY-MM-DD format`);
  }
  return d;
}

export const toDateString = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);

export const todayString = () => new Date().toISOString().slice(0, 10);

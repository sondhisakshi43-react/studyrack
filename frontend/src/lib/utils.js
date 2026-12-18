import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const cn = (...inputs) => twMerge(clsx(inputs));

export const formatBytes = (b) =>
  b < 1024 ? `${b} B` : b < 1024 ** 2 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1024 ** 2).toFixed(1)} MB`;

/** Local calendar day as YYYY-MM-DD (what the agent and task API use). */
export const localDateString = (d = new Date()) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};

/** Task dates are stored at 12:00 UTC; the UTC calendar day is the task's day. */
export const taskDay = (iso) => (iso ? String(iso).slice(0, 10) : '');

export const formatDay = (yyyyMmDd, opts = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  yyyyMmDd ? new Date(`${yyyyMmDd}T12:00:00`).toLocaleDateString(undefined, opts) : '';

export const formatDateTime = (iso) =>
  new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export const timeAgo = (iso) => {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

export const daysUntil = (yyyyMmDd) => {
  if (!yyyyMmDd) return null;
  const today = new Date(`${localDateString()}T12:00:00`);
  const target = new Date(`${yyyyMmDd}T12:00:00`);
  return Math.round((target - today) / 86400000);
};

export const messageText = (m) =>
  (m.parts || [])
    .filter((p) => p.type === 'text')
    .map((p) => p.text)
    .join('');

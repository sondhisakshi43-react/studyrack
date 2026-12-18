import multer from 'multer';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

const memory = multer.memoryStorage();

/** PDF upload: size limit + MIME/extension filter. Magic bytes are checked in assertPdf. */
export const pdfUpload = multer({
  storage: memory,
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const okType = file.mimetype === 'application/pdf';
    const okExt = /\.pdf$/i.test(file.originalname);
    if (!okType || !okExt) return cb(new AppError(415, 'Only PDF files are allowed'));
    cb(null, true);
  },
}).single('file');

/** A renamed .exe with a .pdf extension still fails here. */
export function assertPdf(buffer) {
  if (!buffer || buffer.length < 5 || buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
    throw new AppError(415, 'File is not a valid PDF');
  }
}

const AUDIO_TYPES = new Set([
  'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/m4a',
  'audio/x-m4a', 'audio/wav', 'audio/x-wav', 'audio/wave',
]);

/** Voice upload: 25 MB is Whisper's own limit; we cap at 10 MB (~10 min of webm/opus). */
export const audioUpload = multer({
  storage: memory,
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const base = file.mimetype.split(';')[0];
    if (!AUDIO_TYPES.has(base)) return cb(new AppError(415, 'Unsupported audio format'));
    cb(null, true);
  },
}).single('audio');

/** Wraps a multer middleware so its errors become clean JSON errors. */
export const handleUpload = (mw) => (req, res, next) =>
  mw(req, res, (err) => {
    if (!err) return next();
    if (err instanceof AppError) return next(err);
    if (err.code === 'LIMIT_FILE_SIZE') {
      return next(new AppError(413, `File too large. Max ${err.field === 'audio' ? 10 : env.MAX_UPLOAD_MB} MB`));
    }
    next(new AppError(400, err.message || 'Upload failed'));
  });

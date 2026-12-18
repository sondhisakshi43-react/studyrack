import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { DocumentModel } from '../models/Document.js';
import { Conversation } from '../models/Conversation.js';
import { pdfUpload, handleUpload, assertPdf } from '../middleware/upload.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { AppError, assertObjectId, notFound } from '../utils/errors.js';
import { extractPdfPages } from '../services/pdf.js';
import { ingestDocument, removeDocumentData } from '../services/ingest.js';
import { models } from '../services/ai.js';

const router = Router();

const view = (d) => ({
  id: d._id.toString(),
  title: d.title,
  originalName: d.originalName,
  sizeBytes: d.sizeBytes,
  pageCount: d.pageCount,
  chunkCount: d.chunkCount,
  status: d.status,
  error: d.error || null,
  createdAt: d.createdAt,
});

const ownDoc = async (req) => {
  assertObjectId(req.params.id, 'Document');
  const doc = await DocumentModel.findOne({ _id: req.params.id, user: req.user._id });
  if (!doc) throw notFound('Document');
  return doc;
};

router.get('/', async (req, res) => {
  const docs = await DocumentModel.find({ user: req.user._id }).sort({ createdAt: -1 });
  res.json({ documents: docs.map(view) });
});

/**
 * Upload: validate type/size (multer) -> magic bytes -> extract pages synchronously
 * (fast, no network, so broken PDFs get an immediate 4xx) -> respond 201 with
 * status "processing" -> chunk + embed in the background. Client polls status.
 */
router.post('/', aiLimiter, handleUpload(pdfUpload), async (req, res) => {
  if (!req.file) throw new AppError(400, 'Attach a PDF in the "file" field');
  assertPdf(req.file.buffer);
  models.embedding(); // fail fast with 503 if AI is not configured

  const { pageCount, pages } = await extractPdfPages(req.file.buffer, { maxPages: env.MAX_PAGES });
  const textChars = pages.reduce((s, p) => s + p.text.length, 0);
  if (textChars < 50) {
    throw new AppError(422, 'No selectable text found in this PDF. Scanned/image-only PDFs are not supported.');
  }

  const title = (req.body?.title || req.file.originalname.replace(/\.pdf$/i, '')).toString().trim().slice(0, 200);
  const doc = await DocumentModel.create({
    user: req.user._id,
    title: title || 'Untitled document',
    originalName: req.file.originalname.slice(0, 255),
    sizeBytes: req.file.size,
    pageCount,
    status: 'processing',
  });

  ingestDocument(doc, pages); // intentionally not awaited
  res.status(201).json({ document: view(doc) });
});

router.get('/:id', async (req, res) => {
  res.json({ document: view(await ownDoc(req)) });
});

router.patch('/:id', validate(z.object({ title: z.string().trim().min(1).max(200) })), async (req, res) => {
  const doc = await ownDoc(req);
  doc.title = req.body.title;
  await doc.save();
  res.json({ document: view(doc) });
});

router.delete('/:id', async (req, res) => {
  const doc = await ownDoc(req);
  await removeDocumentData(req.user._id, doc._id);
  await Conversation.updateMany({ user: req.user._id, document: doc._id }, { document: null });
  await doc.deleteOne();
  res.status(204).end();
});

export default router;

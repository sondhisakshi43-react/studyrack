import { extractText, getDocumentProxy } from 'unpdf';
import { AppError } from '../utils/errors.js';

/**
 * Extracts text page-by-page. Keeping pages separate is what makes
 * "source + page" citations possible later.
 * @returns {Promise<{ pageCount: number, pages: { page: number, text: string }[] }>}
 */
export async function extractPdfPages(buffer, { maxPages }) {
  let pdf;
  try {
    pdf = await getDocumentProxy(new Uint8Array(buffer));
  } catch {
    throw new AppError(422, 'Could not read this PDF. It may be corrupted or password-protected.');
  }
  if (pdf.numPages > maxPages) {
    throw new AppError(422, `PDF has ${pdf.numPages} pages; the limit is ${maxPages}.`);
  }
  const { totalPages, text } = await extractText(pdf, { mergePages: false });
  const pages = text.map((t, i) => ({ page: i + 1, text: normalize(t) }));
  return { pageCount: totalPages, pages };
}

function normalize(text) {
  return text
    .replace(/\u0000/g, '')
    .replace(/-\n(?=[a-z])/g, '') // join hyphenated line breaks
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

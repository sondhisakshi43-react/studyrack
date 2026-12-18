/**
 * Page-aware chunking.
 *
 * - CHUNK_SIZE ~1000 characters (~250 tokens): small enough that 5 retrieved
 *   chunks fit in a cheap prompt, large enough to hold a full definition/MCQ.
 * - CHUNK_OVERLAP ~200 characters: a sentence that straddles a boundary still
 *   appears whole in at least one chunk.
 * - Chunks never cross a page boundary, so each chunk has exactly one page
 *   number to cite.
 * - Splits on paragraph -> sentence -> word boundaries, never mid-word.
 */
export function chunkPages(pages, { chunkSize = 1000, overlap = 200 } = {}) {
  if (overlap >= chunkSize) throw new Error('overlap must be smaller than chunkSize');
  const chunks = [];

  for (const { page, text } of pages) {
    if (!text || text.length < 30) continue; // skip blank / image-only pages
    const units = splitUnits(text, chunkSize);
    let current = '';

    for (const unit of units) {
      if (current && current.length + unit.length + 1 > chunkSize) {
        chunks.push({ page, text: current.trim() });
        current = tail(current, overlap);
      }
      current = current ? `${current} ${unit}` : unit;
    }
    if (current.trim().length >= 30) chunks.push({ page, text: current.trim() });
  }

  return chunks.map((c, index) => ({ ...c, index }));
}

/** Break text into sentence-ish units no longer than maxLen. */
function splitUnits(text, maxLen) {
  const sentences = text
    .split(/\n{2,}/)
    .flatMap((para) => para.replace(/\n/g, ' ').match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g) || [])
    .map((s) => s.trim())
    .filter(Boolean);

  const units = [];
  for (const s of sentences) {
    if (s.length <= maxLen) {
      units.push(s);
      continue;
    }
    // very long "sentence" (tables, code): split on words
    let buf = '';
    for (const word of s.split(/\s+/)) {
      if (buf.length + word.length + 1 > maxLen) {
        units.push(buf);
        buf = '';
      }
      buf = buf ? `${buf} ${word}` : word.slice(0, maxLen);
    }
    if (buf) units.push(buf);
  }
  return units;
}

/** Last `size` characters, starting at a word boundary. */
function tail(text, size) {
  if (size <= 0) return '';
  const slice = text.slice(-size);
  const firstSpace = slice.indexOf(' ');
  return firstSpace === -1 ? slice : slice.slice(firstSpace + 1);
}

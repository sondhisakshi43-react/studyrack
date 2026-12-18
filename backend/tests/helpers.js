import { MockLanguageModelV4, MockEmbeddingModelV4, MockTranscriptionModelV4, MockSpeechModelV4, convertArrayToReadableStream } from 'ai/test';

/* ------------------------------------------------------------------ */
/* Tiny valid PDF builder (one text page per entry) — no fixtures needed */
/* ------------------------------------------------------------------ */
export function buildPdf(pages) {
  const objects = [];
  const add = (body) => objects.push(body) && objects.length;
  const catalog = add(null);
  const pagesObj = add(null);
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const kids = [];
  for (const text of pages) {
    const lines = text.match(/.{1,90}(\s|$)/g) || [text];
    const content = `BT /F1 11 Tf 50 780 Td 14 TL ${lines
      .map((l) => `(${l.trim().replace(/[()\\]/g, '')}) Tj T*`)
      .join(' ')} ET`;
    const contentObj = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    kids.push(
      add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 612 842] /Contents ${contentObj} 0 R /Resources << /Font << /F1 ${font} 0 R >> >> >>`),
    );
  }
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objects[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;

  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

/* ------------------------------------------------------------------ */
/* Mock models                                                         */
/* ------------------------------------------------------------------ */
const DIM = 256;
/** Deterministic hashed bag-of-words embedding: texts sharing words are similar. */
export function fakeEmbed(text) {
  const v = new Array(DIM).fill(0);
  for (const w of (text.toLowerCase().match(/[a-z]{3,}/g) || [])) {
    let h = 0;
    for (const ch of w) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    v[h % DIM] += 1;
  }
  return v;
}

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 10, text: 10, reasoning: 0 },
};

export const textStream = (text) => ({
  stream: convertArrayToReadableStream([
    { type: 'stream-start', warnings: [] },
    { type: 'text-start', id: 't1' },
    ...text.split(/(?<= )/).map((delta) => ({ type: 'text-delta', id: 't1', delta })),
    { type: 'text-end', id: 't1' },
    { type: 'finish', finishReason: { unified: 'stop', raw: 'stop' }, usage },
  ]),
});

export const toolCallStream = (calls) => ({
  stream: convertArrayToReadableStream([
    { type: 'stream-start', warnings: [] },
    ...calls.map((c, i) => ({ type: 'tool-call', toolCallId: `call_${c.toolName}_${i}_${Math.random().toString(36).slice(2, 7)}`, toolName: c.toolName, input: JSON.stringify(c.input) })),
    { type: 'finish', finishReason: { unified: 'tool-calls', raw: 'tool_calls' }, usage },
  ]),
});

export const jsonResult = (obj) => ({
  content: [{ type: 'text', text: JSON.stringify(obj) }],
  finishReason: { unified: 'stop', raw: 'stop' },
  usage,
  warnings: [],
});

export function createMocks() {
  const state = { streamScript: [], structured: {}, generateText: 'Mock voice answer from page 1.' };

  const chat = new MockLanguageModelV4({
    doStream: async () => {
      const next = state.streamScript.shift();
      if (!next) return textStream('Photosynthesis converts light energy into chemical energy in chloroplasts [1].');
      return next;
    },
    doGenerate: async (options) => {
      const name = options.responseFormat?.name;
      if (name && state.structured[name]) {
        const v = state.structured[name];
        return jsonResult(Array.isArray(v) ? v.shift() : v);
      }
      return { ...jsonResult(null), content: [{ type: 'text', text: state.generateText }] };
    },
  });

  const embedding = new MockEmbeddingModelV4({
    maxEmbeddingsPerCall: 100,
    doEmbed: async ({ values }) => ({ embeddings: values.map(fakeEmbed), warnings: [] }),
  });

  const transcription = new MockTranscriptionModelV4({
    doGenerate: async () => ({
      text: 'Where does photosynthesis take place in green plants?',
      segments: [],
      language: 'en',
      durationInSeconds: 2,
      warnings: [],
      response: { timestamp: new Date(), modelId: 'mock-whisper' },
    }),
  });

  const speech = new MockSpeechModelV4({
    doGenerate: async () => ({
      audio: new Uint8Array([0xff, 0xfb, 0x90, 0x00, 1, 2, 3]),
      warnings: [],
      response: { timestamp: new Date(), modelId: 'mock-tts' },
    }),
  });

  return { models: { chat, embedding, transcription, speech }, state };
}

/** Parse an AI SDK UI message SSE body into its JSON chunks. */
export function parseSse(body) {
  return body
    .split('\n')
    .filter((l) => l.startsWith('data: ') && l !== 'data: [DONE]')
    .map((l) => JSON.parse(l.slice(6)));
}

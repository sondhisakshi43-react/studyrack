/**
 * End-to-end API tests: real Express app + real MongoDB (in-memory) + real
 * PDF parsing/chunking/retrieval. Only the model calls are mocked.
 * Run: npm test
 */
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { buildPdf, createMocks, parseSse, textStream, toolCallStream } from './helpers.js';

let mongod;
let server;
let base;
let mocks;
let mongoose;

const PAGES = [
  'Photosynthesis is the process by which green plants convert light energy into chemical energy. It takes place in the chloroplasts, which contain the pigment chlorophyll. The overall equation uses carbon dioxide and water to produce glucose and oxygen.',
  'The Indian Constitution was adopted on 26 November 1949 and came into force on 26 January 1950. Dr B R Ambedkar chaired the Drafting Committee. The Preamble declares India a sovereign socialist secular democratic republic.',
  'Newton first law of motion states that a body remains at rest or in uniform motion unless acted upon by an external force. This property is called inertia. The SI unit of force is the newton.',
];

before(async () => {
  mongod = await MongoMemoryServer.create();
  Object.assign(process.env, {
    NODE_ENV: 'test',
    MONGODB_URI: mongod.getUri('studyrack-test'),
    JWT_SECRET: 'test-secret-test-secret-test-secret',
    VECTOR_STORE: 'mongo',
    MIN_RELEVANCE: '0.2',
    MAX_UPLOAD_MB: '1',
    AI_RATE_LIMIT_PER_MIN: '500',
  });
  delete process.env.OPENAI_API_KEY;

  mongoose = (await import('mongoose')).default;
  const { connectDB } = await import('../src/config/db.js');
  const { createApp } = await import('../src/app.js');
  const { setModelOverrides } = await import('../src/services/ai.js');

  await connectDB(process.env.MONGODB_URI);
  mocks = createMocks();
  setModelOverrides(mocks.models);

  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server?.close();
  await mongoose?.disconnect();
  await mongod?.stop();
});

/* ---------------- helpers ---------------- */
async function api(path, { token, method = 'GET', body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(base + path, { method, headers, body: payload });
  const type = res.headers.get('content-type') || '';
  const data = type.includes('json') ? await res.json() : type.includes('text') ? await res.text() : await res.arrayBuffer();
  return { status: res.status, data, headers: res.headers };
}

async function register(name) {
  const email = `${name.toLowerCase()}-${Date.now()}@test.dev`;
  const r = await api('/api/auth/register', { method: 'POST', body: { name, email, password: 'Passw0rd!' } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return { token: r.data.token, user: r.data.user, email };
}

function pdfForm(buffer, filename = 'notes.pdf', type = 'application/pdf') {
  const form = new FormData();
  form.append('file', new Blob([buffer], { type }), filename);
  return form;
}

async function uploadAndWait(token, pages = PAGES, title) {
  const form = pdfForm(buildPdf(pages));
  if (title) form.append('title', title);
  const r = await api('/api/documents', { token, method: 'POST', form });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.equal(r.data.document.status, 'processing');
  for (let i = 0; i < 50; i++) {
    const s = await api(`/api/documents/${r.data.document.id}`, { token });
    if (s.data.document.status !== 'processing') return s.data.document;
    await new Promise((res) => setTimeout(res, 50));
  }
  throw new Error('document never finished processing');
}

const userMsg = (text) => ({ id: `u_${Math.random().toString(36).slice(2)}`, role: 'user', parts: [{ type: 'text', text }] });

/* ================================================================== */
let A; // user A
let B; // user B
let docA;

describe('Auth & multi-user', () => {
  test('register validates input', async () => {
    const r = await api('/api/auth/register', { method: 'POST', body: { name: 'X', email: 'bad', password: 'short' } });
    assert.equal(r.status, 400);
    assert.ok(r.data.details.length >= 1);
  });

  test('register + login + me', async () => {
    A = await register('Alice');
    B = await register('Bob');
    assert.ok(A.token && B.token);
    assert.equal(A.user.password, undefined, 'password hash must never be returned');

    const dup = await api('/api/auth/register', { method: 'POST', body: { name: 'Alice', email: A.email, password: 'Passw0rd!' } });
    assert.equal(dup.status, 409);

    const bad = await api('/api/auth/login', { method: 'POST', body: { email: A.email, password: 'wrongpass1' } });
    assert.equal(bad.status, 401);

    const ok = await api('/api/auth/login', { method: 'POST', body: { email: A.email, password: 'Passw0rd!' } });
    assert.equal(ok.status, 200);
    const me = await api('/api/auth/me', { token: ok.data.token });
    assert.equal(me.data.user.email, A.email);
  });

  test('password is stored hashed with bcrypt', async () => {
    const { User } = await import('../src/models/User.js');
    const u = await User.findOne({ email: A.email }).select('+password');
    assert.match(u.password, /^\$2[aby]\$12\$/);
  });

  test('protected routes reject missing/invalid tokens', async () => {
    assert.equal((await api('/api/documents')).status, 401);
    assert.equal((await api('/api/documents', { token: 'garbage' })).status, 401);
    assert.equal((await api('/api/tasks', { token: `${A.token}x` })).status, 401);
  });

  test('profile update sets exam date', async () => {
    const r = await api('/api/auth/me', { token: A.token, method: 'PATCH', body: { examName: 'UPSC Prelims', examDate: '2027-05-24' } });
    assert.equal(r.status, 200);
    assert.equal(r.data.user.examName, 'UPSC Prelims');
    assert.equal(r.data.user.examDate.slice(0, 10), '2027-05-24');
  });
});

describe('Upload pipeline', () => {
  test('rejects non-PDF type', async () => {
    const r = await api('/api/documents', { token: A.token, method: 'POST', form: pdfForm(Buffer.from('hello'), 'a.txt', 'text/plain') });
    assert.equal(r.status, 415);
  });

  test('rejects a fake PDF (magic bytes)', async () => {
    const r = await api('/api/documents', { token: A.token, method: 'POST', form: pdfForm(Buffer.from('MZ not a pdf at all')) });
    assert.equal(r.status, 415);
  });

  test('rejects files over the size limit', async () => {
    const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(1.2 * 1024 * 1024, 32)]);
    const r = await api('/api/documents', { token: A.token, method: 'POST', form: pdfForm(big) });
    assert.equal(r.status, 413);
  });

  test('parses, chunks, embeds and stores a real PDF per user', async () => {
    docA = await uploadAndWait(A.token, PAGES, 'General Studies Notes');
    assert.equal(docA.status, 'ready', docA.error);
    assert.equal(docA.pageCount, 3);
    assert.ok(docA.chunkCount >= 3);

    const { Chunk } = await import('../src/models/Chunk.js');
    const chunks = await Chunk.find({ document: docA.id }).select('+embedding');
    assert.ok(chunks.every((c) => c.user.toString() === A.user.id));
    assert.deepEqual([...new Set(chunks.map((c) => c.page))].sort(), [1, 2, 3]);
    assert.ok(chunks.every((c) => c.embedding.length > 0));
  });

  test('chunker respects size and overlap', async () => {
    const { chunkPages } = await import('../src/services/chunker.js');
    const text = Array.from({ length: 60 }, (_, i) => `Sentence number ${i} talks about topic ${i}.`).join(' ');
    const chunks = chunkPages([{ page: 7, text }], { chunkSize: 300, overlap: 60 });
    assert.ok(chunks.length > 3);
    assert.ok(chunks.every((c) => c.text.length <= 300 && c.page === 7));
    const tailWords = chunks[0].text.split(' ').slice(-3).join(' ');
    assert.ok(chunks[1].text.includes(tailWords), 'consecutive chunks overlap');
  });

  test('user B cannot see, read or delete user A documents', async () => {
    const list = await api('/api/documents', { token: B.token });
    assert.equal(list.data.documents.length, 0);
    assert.equal((await api(`/api/documents/${docA.id}`, { token: B.token })).status, 404);
    assert.equal((await api(`/api/documents/${docA.id}`, { token: B.token, method: 'DELETE' })).status, 404);
    assert.equal((await api(`/api/documents/${docA.id}`, { token: A.token })).status, 200);
  });
});

describe('RAG chat (streaming, citations, honest fallback, persistence)', () => {
  let convo;

  test('streams a grounded answer with citations and saves the conversation', async () => {
    const c = await api('/api/conversations', { token: A.token, method: 'POST', body: { kind: 'chat', documentId: null } });
    assert.equal(c.status, 201);
    convo = c.data.conversation;

    const res = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${A.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversationId: convo.id, message: userMsg('Where does photosynthesis take place and which pigment is involved?') }),
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/event-stream/);
    assert.ok(res.headers.get('ratelimit') || res.headers.get('ratelimit-policy'), 'AI endpoint is rate limited');
    const parts = parseSse(await res.text());

    const cites = parts.find((p) => p.type === 'data-citations');
    assert.ok(cites, 'citations part streamed');
    assert.equal(cites.data.found, true);
    assert.equal(cites.data.citations[0].page, 1, 'top citation is page 1 (photosynthesis)');
    assert.equal(cites.data.citations[0].documentTitle, 'General Studies Notes');
    const text = parts.filter((p) => p.type === 'text-delta').map((p) => p.delta).join('');
    assert.match(text, /chloroplasts \[1\]/);

    // the system prompt carried the retrieved sources
    const call = mocks.models.chat.doStreamCalls.at(-1);
    const system = call.prompt.find((m) => m.role === 'system').content;
    assert.match(system, /\[1\] \(General Studies Notes, page 1\)/);
    assert.match(system, /If the SOURCES do not contain the answer/);

    await new Promise((r) => setTimeout(r, 100));
    const saved = await api(`/api/conversations/${convo.id}`, { token: A.token });
    assert.equal(saved.data.conversation.messages.length, 2);
    assert.equal(saved.data.conversation.messages[1].role, 'assistant');
    assert.ok(saved.data.conversation.messages[1].parts.some((p) => p.type === 'data-citations'));
    assert.match(saved.data.conversation.title, /photosynthesis/i);
  });

  test('follow-up turn includes conversation memory', async () => {
    const res = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${A.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversationId: convo.id, message: userMsg('What does it produce?') }),
    });
    await res.text();
    const call = mocks.models.chat.doStreamCalls.at(-1);
    const userTurns = call.prompt.filter((m) => m.role === 'user');
    assert.equal(userTurns.length, 2, 'previous user turn is in the model context');
    await new Promise((r) => setTimeout(r, 100));
    const saved = await api(`/api/conversations/${convo.id}`, { token: A.token });
    assert.equal(saved.data.conversation.messages.length, 4);
  });

  test('off-topic question inside an on-topic conversation still falls back (no history leak into retrieval)', async () => {
    const before = mocks.models.chat.doStreamCalls.length;
    const res = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${A.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversationId: convo.id, message: userMsg('Explain quantum chromodynamics gluon confinement') }),
    });
    const parts = parseSse(await res.text());
    assert.equal(parts.find((p) => p.type === 'data-citations').data.found, false);
    assert.equal(mocks.models.chat.doStreamCalls.length, before);
  });

  test('retry of the same message replaces the turn instead of duplicating it', async () => {
    await new Promise((r) => setTimeout(r, 100));
    const beforeMsgs = (await api(`/api/conversations/${convo.id}`, { token: A.token })).data.conversation.messages;
    const lastUser = beforeMsgs.at(-2);
    const res = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${A.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversationId: convo.id, message: lastUser }),
    });
    await res.text();
    await new Promise((r) => setTimeout(r, 100));
    const after = (await api(`/api/conversations/${convo.id}`, { token: A.token })).data.conversation.messages;
    assert.equal(after.length, beforeMsgs.length);
  });

  test('honest fallback: off-topic question does not call the LLM', async () => {
    const before = mocks.models.chat.doStreamCalls.length;
    const c = await api('/api/conversations', { token: A.token, method: 'POST', body: {} });
    const res = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${A.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversationId: c.data.conversation.id, message: userMsg('Explain quantum chromodynamics gluon confinement') }),
    });
    const parts = parseSse(await res.text());
    const text = parts.filter((p) => p.type === 'text-delta').map((p) => p.delta).join('');
    assert.match(text, /couldn't find this in your uploaded material/);
    assert.equal(parts.find((p) => p.type === 'data-citations').data.found, false);
    assert.equal(mocks.models.chat.doStreamCalls.length, before, 'no LLM call when nothing relevant was retrieved');
  });

  test('chat can be scoped to one document; scope is per-user', async () => {
    const docA2 = await uploadAndWait(A.token, ['The Mughal emperor Akbar introduced the Din-i-Ilahi and the Mansabdari system in the sixteenth century.'], 'History');
    const c = await api('/api/conversations', { token: A.token, method: 'POST', body: { documentId: docA2.id } });
    assert.equal(c.data.conversation.documentId, docA2.id);

    const res = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${A.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversationId: c.data.conversation.id, message: userMsg('Where does photosynthesis take place?') }),
    });
    const parts = parseSse(await res.text());
    assert.equal(parts.find((p) => p.type === 'data-citations').data.found, false, 'other documents are out of scope');

    // B cannot scope a chat to A's document, nor use A's conversation
    const bad = await api('/api/conversations', { token: B.token, method: 'POST', body: { documentId: docA.id } });
    assert.equal(bad.status, 404);
    const steal = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${B.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversationId: convo.id, message: userMsg('hi there') }),
    });
    assert.equal(steal.status, 404);
    assert.equal((await api(`/api/conversations/${convo.id}`, { token: B.token })).status, 404);
    assert.equal((await api('/api/conversations', { token: B.token })).data.conversations.length, 0);
  });

  test('user B retrieval never returns user A chunks', async () => {
    const { retrieve } = await import('../src/services/rag.js');
    const rows = await retrieve(new mongoose.Types.ObjectId(B.user.id), 'photosynthesis chloroplasts chlorophyll');
    assert.equal(rows.length, 0);
  });

  test('rejects malformed messages', async () => {
    const r = await api('/api/chat', { token: A.token, method: 'POST', body: { conversationId: convo.id, message: { role: 'system', parts: [] } } });
    assert.equal(r.status, 400);
  });
});

describe('Flashcards & quizzes (Zod structured output)', () => {
  let deck;
  let quiz;

  const cards = [
    { front: 'Where does photosynthesis occur?', back: 'In the chloroplasts.', topic: 'Photosynthesis' },
    { front: 'Which pigment absorbs light?', back: 'Chlorophyll.', topic: 'Photosynthesis' },
    { front: 'When did the Constitution come into force?', back: '26 January 1950.', topic: 'Polity' },
  ];
  const q = (question, correctIndex, topic) => ({
    question,
    options: ['Option A', 'Option B', 'Option C', 'Option D'],
    correctIndex,
    explanation: `Explained from the notes (p. 1) for ${question}`,
    topic,
    difficulty: 'easy',
  });
  const questions = [
    q('Where does photosynthesis occur?', 0, 'Photosynthesis'),
    q('Which pigment absorbs light?', 1, 'Photosynthesis'),
    q('Who chaired the drafting committee?', 2, 'Polity'),
    q('When was the Constitution adopted?', 3, 'Polity'),
    q('What is the SI unit of force?', 0, 'Mechanics'),
  ];

  test('generates a Zod-validated flashcard deck from a document', async () => {
    mocks.state.structured.flashcards = { title: 'GS Flashcards', cards };
    const r = await api('/api/flashcards/generate', { token: A.token, method: 'POST', body: { documentId: docA.id, count: 3 } });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    deck = r.data.deck;
    assert.equal(deck.cards.length, 3);
    const raw = await api(`/api/flashcards/${deck.id}/raw`, { token: A.token });
    assert.deepEqual(raw.data.raw.cards, cards);
  });

  test('invalid structured output is rejected (after one retry)', async () => {
    mocks.state.structured.flashcards = [{ title: 'Bad', cards: [cards[0]] }, { title: 'Bad', cards: [] }];
    const r = await api('/api/flashcards/generate', { token: A.token, method: 'POST', body: { documentId: docA.id } });
    assert.equal(r.status, 502);
    assert.match(r.data.error, /schema validation/);
  });

  test('topic not in the material -> honest refusal', async () => {
    const r = await api('/api/flashcards/generate', { token: A.token, method: 'POST', body: { topic: 'quantum chromodynamics gluons' } });
    assert.equal(r.status, 422);
  });

  test('review: mark known/unknown moves Leitner boxes; queue lists due cards', async () => {
    const [c1, c2] = deck.cards;
    const k = await api(`/api/flashcards/${deck.id}/cards/${c1.id}/review`, { token: A.token, method: 'POST', body: { result: 'known' } });
    assert.equal(k.data.card.box, 1);
    assert.ok(new Date(k.data.card.dueAt) > new Date());
    const u = await api(`/api/flashcards/${deck.id}/cards/${c2.id}/review`, { token: A.token, method: 'POST', body: { result: 'unknown' } });
    assert.equal(u.data.card.status, 'unknown');
    const queue = await api('/api/flashcards/review-queue', { token: A.token });
    assert.ok(queue.data.cards.every((c) => c.id !== c1.id), 'known card is not due');
    assert.ok(queue.data.cards.some((c) => c.id === deck.cards[2].id), 'new card is due');
    assert.equal((await api(`/api/flashcards/${deck.id}`, { token: B.token })).status, 404);
    assert.equal((await api('/api/flashcards/review-queue', { token: B.token })).data.cards.length, 0);
  });

  test('quiz needs at least 5 questions (Zod)', async () => {
    mocks.state.structured.quiz = [{ title: 'Short', questions: questions.slice(0, 3) }, { title: 'Short', questions: questions.slice(0, 3) }];
    const r = await api('/api/quizzes/generate', { token: A.token, method: 'POST', body: { documentId: docA.id, count: 5 } });
    assert.equal(r.status, 502);
  });

  test('generates a quiz; attempt view hides answers', async () => {
    mocks.state.structured.quiz = { title: 'GS Mock Test', questions };
    const r = await api('/api/quizzes/generate', { token: A.token, method: 'POST', body: { documentId: docA.id, count: 5, difficulty: 'easy' } });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    quiz = r.data.quiz;
    assert.equal(quiz.questionCount, 5);

    const view = await api(`/api/quizzes/${quiz.id}`, { token: A.token });
    assert.equal(view.data.quiz.questions.length, 5);
    for (const qq of view.data.quiz.questions) {
      assert.equal(qq.correctIndex, undefined);
      assert.equal(qq.explanation, undefined);
    }
  });

  test('attempt is scored server-side, stored, and feeds weak topics', async () => {
    const view = await api(`/api/quizzes/${quiz.id}`, { token: A.token });
    const ids = view.data.quiz.questions.map((x) => x.id);
    // correct on photosynthesis x2 + mechanics, wrong on both polity questions
    const answers = [0, 1, 0, 0, 0].map((selectedIndex, i) => ({ questionId: ids[i], selectedIndex }));
    const r = await api(`/api/quizzes/${quiz.id}/attempts`, { token: A.token, method: 'POST', body: { answers } });
    assert.equal(r.status, 201);
    assert.equal(r.data.score, 3);
    assert.equal(r.data.percentage, 60);
    assert.ok(r.data.results.every((x) => typeof x.correctIndex === 'number' && x.explanation));

    const history = await api('/api/quizzes/attempts', { token: A.token });
    assert.equal(history.data.attempts.length, 1);
    const weak = await api('/api/quizzes/weak-topics', { token: A.token });
    assert.equal(weak.data.topics[0].topic, 'Polity');
    assert.equal(weak.data.topics[0].weak, true);

    assert.equal((await api('/api/quizzes/attempts', { token: B.token })).data.attempts.length, 0);
    assert.equal((await api(`/api/quizzes/${quiz.id}`, { token: B.token })).status, 404);
    assert.equal((await api(`/api/quizzes/${quiz.id}/attempts`, { token: B.token, method: 'POST', body: { answers } })).status, 404);
  });

  test('shareable public quiz link (no answers leaked)', async () => {
    const s = await api(`/api/quizzes/${quiz.id}/share`, { token: A.token, method: 'POST' });
    const pub = await api(`/api/public/quizzes/${s.data.shareId}`);
    assert.equal(pub.status, 200);
    assert.equal(pub.data.quiz.questions[0].correctIndex, undefined);
    const check = await api(`/api/public/quizzes/${s.data.shareId}/check`, {
      method: 'POST',
      body: { answers: [{ questionId: pub.data.quiz.questions[0].id, selectedIndex: 0 }] },
    });
    assert.equal(check.data.results[0].correct, true);
    await api(`/api/quizzes/${quiz.id}/share`, { token: A.token, method: 'DELETE' });
    assert.equal((await api(`/api/public/quizzes/${s.data.shareId}`)).status, 404);
  });

  test('many unshared quizzes can coexist (unique share index ignores them)', async () => {
    await mongoose.model('Quiz').syncIndexes(); // build the unique index first, as in production
    mocks.state.structured.quiz = { title: 'Mock A', questions };
    const a = await api('/api/quizzes/generate', { token: A.token, method: 'POST', body: { documentId: docA.id, count: 5 } });
    mocks.state.structured.quiz = { title: 'Mock B', questions };
    const b = await api('/api/quizzes/generate', { token: A.token, method: 'POST', body: { documentId: docA.id, count: 5 } });
    assert.equal(a.status, 201, JSON.stringify(a.data));
    assert.equal(b.status, 201, JSON.stringify(b.data));
  });
});

describe('Voice mode', () => {
  test('transcribe -> ask -> speak', async () => {
    const form = new FormData();
    form.append('audio', new Blob([new Uint8Array([26, 69, 223, 163, 1, 2, 3])], { type: 'audio/webm' }), 'q.webm');
    const t = await api('/api/voice/transcribe', { token: A.token, method: 'POST', form });
    assert.equal(t.status, 200, JSON.stringify(t.data));
    assert.equal(t.data.text, 'Where does photosynthesis take place in green plants?');

    const a = await api('/api/voice/ask', { token: A.token, method: 'POST', body: { question: t.data.text } });
    assert.equal(a.status, 200);
    assert.equal(a.data.found, true);
    assert.equal(a.data.citations[0].page, 1);
    assert.equal(a.data.speech, 'browser', 'default TTS is the free browser voice');

    const s = await api('/api/voice/speak', { token: A.token, method: 'POST', body: { text: a.data.answer } });
    assert.equal(s.status, 200);
    assert.equal(s.headers.get('content-type'), 'audio/mpeg');
    assert.ok(s.data.byteLength > 0);
  });

  test('voice rejects non-audio uploads and answers honestly off-topic', async () => {
    const form = new FormData();
    form.append('audio', new Blob([Buffer.from('x')], { type: 'text/plain' }), 'x.txt');
    assert.equal((await api('/api/voice/transcribe', { token: A.token, method: 'POST', form })).status, 415);
    const a = await api('/api/voice/ask', { token: A.token, method: 'POST', body: { question: 'quantum chromodynamics gluons' } });
    assert.equal(a.data.found, false);
  });

  test('transcription failure is reported gracefully', async () => {
    const original = mocks.models.transcription.doGenerate;
    mocks.models.transcription.doGenerate = async () => {
      throw new Error('upstream exploded');
    };
    const form = new FormData();
    form.append('audio', new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' }), 'q.webm');
    const r = await api('/api/voice/transcribe', { token: A.token, method: 'POST', form });
    mocks.models.transcription.doGenerate = original;
    assert.equal(r.status, 502);
    assert.match(r.data.error, /Transcription failed/);
  });
});

describe('Study plan agent (tool calling)', () => {
  test('multi-step plan: reads schedule, creates dated tasks, recovers from a failing tool, syncs with dashboard', async () => {
    const c = await api('/api/conversations', { token: A.token, method: 'POST', body: { kind: 'agent' } });
    const convoId = c.data.conversation.id;

    mocks.state.streamScript = [
      toolCallStream([{ toolName: 'get_schedule', input: {} }, { toolName: 'list_documents', input: {} }]),
      toolCallStream([
        {
          toolName: 'create_study_tasks',
          input: {
            tasks: [
              { title: 'Read photosynthesis notes', date: '2027-05-14', durationMinutes: 60, type: 'study', topic: 'Photosynthesis' },
              { title: 'Revise Polity', date: '2027-05-15', durationMinutes: 90, type: 'revision', topic: 'Polity' },
              { title: 'Full mock test', date: '2027-05-23', durationMinutes: 120, type: 'mock-test' },
            ],
          },
        },
      ]),
      toolCallStream([{ toolName: 'update_task', input: { taskId: 'not-a-real-id', status: 'done' } }]),
      textStream('I created 3 tasks for your revision. One update failed because the task id was invalid.'),
    ];

    const res = await fetch(`${base}/api/agent`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${A.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversationId: convoId, today: '2027-05-14', message: userMsg('I have 10 days before my exam, plan my revision') }),
    });
    assert.equal(res.status, 200);
    const parts = parseSse(await res.text());

    const inputs = parts.filter((p) => p.type === 'tool-input-available').map((p) => p.toolName);
    assert.deepEqual(inputs, ['get_schedule', 'list_documents', 'create_study_tasks', 'update_task']);
    const created = parts.find((p) => p.type === 'tool-output-available' && p.output?.created);
    assert.equal(created.output.created, 3);
    const failed = parts.find((p) => p.type === 'tool-output-error');
    assert.ok(failed, 'failing tool call is streamed as an error');
    assert.match(failed.errorText, /does not exist/);
    assert.ok(parts.some((p) => p.type === 'text-delta'), 'agent continued after the tool error');

    // the error was fed back to the model so it could recover
    const lastCall = mocks.models.chat.doStreamCalls.at(-1);
    assert.ok(JSON.stringify(lastCall.prompt).includes('does not exist'));
    assert.match(lastCall.prompt.find((m) => m.role === 'system').content, /Today is 2027-05-14/);

    // dashboard sees the same tasks and can edit them
    const tasks = await api('/api/tasks', { token: A.token });
    assert.equal(tasks.data.tasks.length, 3);
    assert.ok(tasks.data.tasks.every((t) => t.createdBy === 'agent'));
    assert.equal(tasks.data.tasks[0].date.slice(0, 10), '2027-05-14');
    const edit = await api(`/api/tasks/${tasks.data.tasks[0].id}`, { token: A.token, method: 'PATCH', body: { status: 'done', date: '2027-05-16' } });
    assert.equal(edit.data.task.status, 'done');

    // ...and the agent's next get_schedule reads the edited state
    const { buildAgentTools } = await import('../src/ai/agentTools.js');
    const { User } = await import('../src/models/User.js');
    const tools = buildAgentTools(await User.findById(A.user.id));
    const sched = await tools.get_schedule.execute({}, { toolCallId: 'x', messages: [] });
    assert.ok(sched.tasks.some((t) => t.status === 'done' && t.date === '2027-05-16'));
    assert.equal(sched.exam.name, 'UPSC Prelims');

    await new Promise((r) => setTimeout(r, 100));
    const saved = await api(`/api/conversations/${convoId}`, { token: A.token });
    const assistant = saved.data.conversation.messages.at(-1);
    assert.ok(assistant.parts.some((p) => p.type === 'tool-create_study_tasks' && p.state === 'output-available'));
    assert.ok(assistant.parts.some((p) => p.type === 'tool-update_task' && p.state === 'output-error'));
  });

  test('agent tools are scoped to the calling user', async () => {
    const { buildAgentTools } = await import('../src/ai/agentTools.js');
    const { User } = await import('../src/models/User.js');
    const aTasks = (await api('/api/tasks', { token: A.token })).data.tasks;
    const toolsB = buildAgentTools(await User.findById(B.user.id));
    const sched = await toolsB.get_schedule.execute({}, {});
    assert.equal(sched.count, 0);
    await assert.rejects(() => toolsB.update_task.execute({ taskId: aTasks[0].id, status: 'skipped' }, {}), /not found/);
    await assert.rejects(() => toolsB.delete_task.execute({ taskId: aTasks[0].id }, {}), /not found/);
    assert.equal((await api(`/api/tasks/${aTasks[0].id}`, { token: B.token, method: 'PATCH', body: { status: 'skipped' } })).status, 404);
    assert.equal((await api(`/api/tasks/${aTasks[0].id}`, { token: B.token, method: 'DELETE' })).status, 404);
  });

  test('dashboard task CRUD validates input', async () => {
    const bad = await api('/api/tasks', { token: B.token, method: 'POST', body: { title: 'x', date: '14-05-2027' } });
    assert.equal(bad.status, 400);
    const impossible = await api('/api/tasks', { token: B.token, method: 'POST', body: { title: 'Read NCERT', date: '2027-02-30' } });
    assert.equal(impossible.status, 400, 'invalid calendar date is a 400, not a server error');
    const ok = await api('/api/tasks', { token: B.token, method: 'POST', body: { title: 'Read NCERT', date: '2027-02-28' } });
    assert.equal(ok.status, 201);
    assert.equal(ok.data.task.createdBy, 'user');
    await api(`/api/tasks/${ok.data.task.id}`, { token: B.token, method: 'DELETE' });
  });
});

describe('Dashboard & cleanup', () => {
  test('dashboard summary is per-user', async () => {
    const a = await api('/api/dashboard', { token: A.token });
    assert.equal(a.status, 200);
    assert.equal(a.data.counts.documents, 2);
    assert.equal(a.data.tasks.total, 3);
    assert.equal(a.data.exam.name, 'UPSC Prelims');
    const b = await api('/api/dashboard', { token: B.token });
    assert.equal(b.data.counts.documents, 0);
    assert.equal(b.data.tasks.total, 0);
  });

  test('deleting a document removes its chunks/vectors', async () => {
    const r = await api(`/api/documents/${docA.id}`, { token: A.token, method: 'DELETE' });
    assert.equal(r.status, 204);
    const { Chunk } = await import('../src/models/Chunk.js');
    assert.equal(await Chunk.countDocuments({ document: docA.id }), 0);
  });

  test('unknown routes return JSON 404', async () => {
    const r = await api('/api/nope', { token: A.token });
    assert.equal(r.status, 404);
    assert.ok(r.data.error);
  });
});

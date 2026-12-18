/**
 * LOCAL UI TESTING ONLY — never deploy this.
 * Boots the real API on an in-memory MongoDB with mock AI models, so the whole
 * frontend can be clicked through without an OpenAI key or a database.
 *   npm run mock
 */
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createMocks, textStream, toolCallStream, jsonResult } from './helpers.js';

const mongod = await MongoMemoryServer.create();
Object.assign(process.env, {
  NODE_ENV: 'development',
  MONGODB_URI: mongod.getUri('studyrack-mock'),
  JWT_SECRET: 'mock-server-secret-not-for-production',
  VECTOR_STORE: 'mongo',
  MIN_RELEVANCE: '0.15',
  PORT: process.env.PORT || '5000',
});
delete process.env.OPENAI_API_KEY;

const { connectDB } = await import('../src/config/db.js');
const { createApp } = await import('../src/app.js');
const { setModelOverrides } = await import('../src/services/ai.js');
await connectDB(process.env.MONGODB_URI);

const mocks = createMocks();
const day = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
};

// Scripted "agent": reads schedule + documents, creates a plan, then tries a bad update (failure demo).
mocks.models.chat.doStream = async (options) => {
  if (!options.tools?.length) {
    const system = options.prompt.find((m) => m.role === 'system')?.content || '';
    const first = system.match(/\[1\] \(([^,]+), page (\d+)\)\n([^\n]+)/);
    return textStream(
      first
        ? `**Mock answer** based on your notes: ${first[3].slice(0, 160)} [1]\n\n- Grounded in *${first[1]}*, page ${first[2]} [1]`
        : 'Mock answer [1]',
    );
  }
  const toolResults = options.prompt.filter((m) => m.role === 'tool').length;
  if (toolResults === 0) return toolCallStream([{ toolName: 'get_schedule', input: {} }, { toolName: 'list_documents', input: {} }]);
  if (toolResults === 1) {
    return toolCallStream([
      {
        toolName: 'create_study_tasks',
        input: {
          tasks: [
            { title: 'Read chapter notes', date: day(0), durationMinutes: 60, type: 'study', topic: 'Core concepts' },
            { title: 'Revise key dates', date: day(1), durationMinutes: 45, type: 'revision', topic: 'Dates' },
            { title: 'Practice MCQs', date: day(2), durationMinutes: 60, type: 'practice', topic: 'MCQs' },
            { title: 'Full mock test', date: day(3), durationMinutes: 120, type: 'mock-test' },
          ],
        },
      },
    ]);
  }
  if (toolResults === 2) return toolCallStream([{ toolName: 'update_task', input: { taskId: 'task-that-does-not-exist', status: 'done' } }]);
  return textStream('I added **4 tasks** over the next 4 days. One update failed because that task id does not exist — I left your plan unchanged for it.');
};

mocks.models.chat.doGenerate = async (options) => {
  const name = options.responseFormat?.name;
  if (name === 'flashcards') {
    return jsonResult({
      title: 'Mock revision deck',
      cards: [
        { front: 'What is photosynthesis?', back: 'Conversion of light energy into chemical energy in chloroplasts.', topic: 'Biology' },
        { front: 'When did the Constitution come into force?', back: '26 January 1950.', topic: 'Polity' },
        { front: 'SI unit of force?', back: 'The newton.', topic: 'Physics' },
      ],
    });
  }
  if (name === 'quiz') {
    const q = (question, options, correctIndex, topic) => ({ question, options, correctIndex, explanation: `From your notes (p. 1): the answer is "${options[correctIndex]}".`, topic, difficulty: 'medium' });
    return jsonResult({
      title: 'Mock GS test',
      questions: [
        q('Where does photosynthesis occur?', ['Mitochondria', 'Chloroplasts', 'Nucleus', 'Ribosome'], 1, 'Biology'),
        q('Which pigment absorbs light?', ['Chlorophyll', 'Haemoglobin', 'Melanin', 'Keratin'], 0, 'Biology'),
        q('Constitution came into force on?', ['15 Aug 1947', '26 Nov 1949', '26 Jan 1950', '2 Oct 1950'], 2, 'Polity'),
        q('Who chaired the Drafting Committee?', ['Nehru', 'Patel', 'Prasad', 'Ambedkar'], 3, 'Polity'),
        q('SI unit of force?', ['Joule', 'Newton', 'Pascal', 'Watt'], 1, 'Physics'),
      ],
    });
  }
  return { ...jsonResult(null), content: [{ type: 'text', text: 'According to your notes on page 1, photosynthesis happens in the chloroplasts.' }] };
};

setModelOverrides(mocks.models);
createApp().listen(process.env.PORT, () => console.log(`MOCK StudyRack API on http://localhost:${process.env.PORT} (in-memory DB, mock AI)`));

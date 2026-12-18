# StudyRack — AI Exam Prep Companion

> Milestone 5 Final Capstone · **Flavour A — Exam Prep Companion** (UPSC, banking, GATE, university semesters)

StudyRack turns a learner's own PDFs (syllabus, notes, previous-year papers) into an active study system:
chat with your notes (with page citations), auto-generated flashcards and MCQ mock tests, a voice tutor,
and an agent that plans revision up to exam day.

| | |
|---|---|
| **Live app** | https://studyrac-ten.vercel.app |
| **API** | https://studyrack-api.onrender.com/api/health (free Render instance: the first request after ~15 min idle takes about a minute) |
| **Demo video (2–3 min)** | `<link>` |
| **Model / provider** | Free tiers only: Google Gemini `gemini-3.5-flash-lite` + `gemini-embedding-001`, Groq `whisper-large-v3-turbo`, browser speech synthesis (OpenAI optional) |
| **Test credentials** | Account 1: `<email>` / `<password>` · Account 2: `<email>` / `<password>` (create both on the live app) |

---

## Features

**Auth & multi-user**
- Register / login with **bcrypt (12 rounds) + JWT**; protected routes on the API (`requireAuth`) and the frontend (`ProtectedRoute`).
- Every collection is scoped by `user`; every query filters on `req.user._id` (never a user id from the request). Pinecone uses **one namespace per user**. Agent tools close over the user id, so the model cannot even name another user.
- Session persists across refresh (JWT in `localStorage`, validated by `GET /api/auth/me`); logout clears the token and remounts all data providers so no previous user's data stays in memory.

**Document pipeline (RAG)**
- PDF upload → type/size/magic-byte validation → page-by-page text extraction (`unpdf`) → page-aware chunking (1000 chars, 200 overlap) → Gemini embeddings (768-d) → vector store (**Pinecone** in production, **Chroma** locally, Mongo fallback for zero-setup dev).
- Hybrid retrieval: dense search (top-k × 3) → relevance threshold → re-rank `0.8·vector + 0.2·keyword overlap` → top 5.
- Answers cite **[n]** markers that map to visible source cards (document title + page + snippet).
- **Honest fallback:** if no chunk passes the relevance threshold the API streams a fixed "not in your material" message **without calling the LLM**; the prompt also forbids outside knowledge.
- Library: multiple documents, rename/delete, processing status, scope chat to **one document or all**.

**Chat**
- Streaming via the **Vercel AI SDK v7** (`streamText` + UI message stream → `useChat`).
- Conversation memory (last 10 messages) + conversations saved to MongoDB as `UIMessage[]` and reloadable; follow-up questions ("what does *it* produce?") include the previous question in retrieval.
- Markdown rendering, "Searching your notes…" status, stop/retry, error states.

**Flashcards & quizzes (structured output)**
- Generated with `generateText` + `Output.object({ schema })` — **Zod-validated** (`backend/src/ai/schemas.js`); invalid output is retried once and then rejected (never saved).
- Flashcards: flip UI, known / still-learning, **spaced repetition** (Leitner boxes 1 → 3 → 7 → 14 → 30 days), cross-deck review queue.
- Quizzes: ≥ 5 MCQs, 4 options, correct answer + explanation citing the page. Answers are **hidden from the client until submit**; scoring is server-side; attempt history and **weak-topic detection** per user.
- "Raw JSON" button shows the exact validated object the model returned.
- Shareable public quiz links (opt-in, answers still checked server-side).

**Voice mode**
- In-browser `MediaRecorder` → **Whisper** transcription (Groq) → grounded short answer → spoken by the browser's built-in **speech synthesis** (free; server TTS via Gemini/OpenAI is optional).
- Visible states: recording · transcribing · thinking · speaking. Graceful handling of a blocked/missing mic, unsupported browser, too-short recordings, transcription or TTS failure (typed-question fallback, text answer always shown).

**Study plan agent (tool calling)**
- 8 tools the model chooses from: `get_schedule`, `list_documents`, `get_weak_topics`, `set_exam_date`, `create_study_tasks`, `update_task`, `delete_task`, `generate_quiz`.
- Multi-step loop (`stopWhen: isStepCount(10)`): e.g. *"I have 10 days before my exam, plan my revision"* → reads schedule + documents + weak topics → creates dated tasks in one call → summarises.
- **Tool-call transparency:** each call is rendered live with its name, arguments, status and result.
- **Failure recovery:** tool errors are returned to the model (it explains and retries sensibly) and rendered as red error cards.
- Tasks live in one collection used by both the agent and the dashboard; the planner refreshes the task board as soon as a schedule-changing tool succeeds, so chat and dashboard stay in sync.

**Frontend quality**
- React 19 + Vite, **Tailwind CSS v4**, shadcn-style component kit (`src/components/ui`), lucide icons, sonner toasts.
- Context for cross-page state (`AuthContext`, `DocumentsContext`, `TasksContext`), a small `useAsync` hook for page data, lazy-loaded routes.
- Responsive (sidebar → drawer on mobile, tabbed planner on mobile); designed empty states, loading skeletons and error states with retry on every page.

**Production readiness**
- No keys in the repo (`.env` is git-ignored; `.env.example` only). Env validated with Zod at boot.
- Upload limits: PDF only (MIME + extension + `%PDF-` magic bytes), 10 MB, 300 pages; audio 10 MB, audio MIME types only.
- Rate limiting: 20 AI requests/min per user on every model-calling endpoint; 30 auth attempts / 15 min per IP; public quiz endpoints limited.
- `helmet`, strict CORS allow-list, 200 KB JSON body limit, ObjectId validation, no stack traces in production responses.

**Stretch goals implemented:** spaced repetition · hybrid search re-ranking · streaming tool-call status · shareable public quiz links.

---

## Architecture

```mermaid
flowchart LR
  subgraph Browser["React + Vite + Tailwind (Vercel)"]
    UI[Pages: Dashboard · Library · Chat · Flashcards · Quizzes · Voice · Planner]
    CTX[(Auth / Documents / Tasks Context)]
    UC[useChat - AI SDK UI]
    MR[MediaRecorder]
  end

  subgraph API["Express API (Render)"]
    AUTH[JWT auth + rate limits]
    UP[Upload: validate → extract pages]
    ING[Ingest: chunk → embed → upsert]
    RAG[Retrieve: vector search → threshold → re-rank]
    CHAT[/api/chat streamText/]
    GEN[/flashcards & quizzes Output.object + Zod/]
    VOICE[/voice transcribe · ask · speak/]
    AGENT[/api/agent streamText + tools/]
    TOOLS[[get_schedule · list_documents · get_weak_topics · set_exam_date · create_study_tasks · update_task · delete_task · generate_quiz]]
  end

  OAI[(Gemini: chat + embeddings · Groq: Whisper)]
  PC[(Pinecone: namespace per user)]
  DB[(MongoDB Atlas: users · documents · chunks · conversations · decks · quizzes · attempts · tasks)]

  UI --> AUTH
  UC -- SSE stream --> CHAT
  UC -- SSE stream --> AGENT
  MR --> VOICE
  UP --> ING --> PC
  ING --> DB
  CHAT --> RAG --> PC
  RAG --> DB
  GEN --> RAG
  VOICE --> RAG
  AGENT --> TOOLS --> DB
  CHAT & GEN & VOICE & AGENT & ING --> OAI
```

**One question end-to-end:** upload → `unpdf` extracts text **per page** → chunker makes ~1000-char chunks that never cross a page → chunk text saved in MongoDB, vectors upserted to Pinecone under `user_<id>` → user asks → question embedded → Pinecone top-15 in the user's namespace (optionally filtered by document) → chunks loaded from Mongo (filtered by user again) → drop below `MIN_RELEVANCE` (0.6 for Gemini: measured unrelated text at 0.47–0.54 and related at 0.73–0.76) → re-rank → top 5 numbered as `[1]…[5]` in the system prompt → `data-citations` part streamed first, then tokens → UI renders `[n]` chips linked to source cards (title + page) → the whole UI message list is saved to MongoDB.

### Folder structure

```
rack/
├── backend/                 Express API (ESM JavaScript)
│   ├── src/
│   │   ├── ai/              prompts.js · schemas.js (Zod) · agentTools.js
│   │   ├── config/          env.js (Zod-validated env) · db.js
│   │   ├── middleware/      auth · rateLimit · upload · validate · error
│   │   ├── models/          User · Document · Chunk · Conversation · FlashcardDeck · Quiz(+Attempt) · StudyTask
│   │   ├── routes/          auth · documents · conversations · chat · flashcards · quizzes · voice · agent · tasks · dashboard
│   │   ├── services/        ai · pdf · chunker · embeddings · ingest · rag · generate · stats · vectorStore/{pinecone,chroma,mongo}
│   │   ├── app.js           express app (exported for tests)
│   │   └── server.js
│   └── tests/               api.test.js (36 end-to-end tests) · helpers.js · mock-server.js
├── frontend/                React (JSX) + Vite + Tailwind v4
│   └── src/
│       ├── components/      ui/ (Button, Card, Form, Feedback, Modal) · chat/ · agent/ · quiz/ · tasks/ · layout/
│       ├── context/         AuthContext · DocumentsContext · TasksContext
│       ├── hooks/           useAsync · useRecorder
│       ├── lib/             api.js (fetch + JWT) · utils.js
│       └── pages/           Login · Register · Dashboard · Library · Chat · Flashcards · DeckReview · Quizzes · QuizTake · Voice · Planner · SharedQuiz
├── render.yaml              API deployment blueprint
└── REQUIREMENTS-CHECKLIST.md
```

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | React 19, Vite 8, React Router 7, Tailwind CSS 4 (+ typography), `@ai-sdk/react`, react-markdown + remark-gfm, lucide-react, sonner |
| Backend | Node ≥ 22, Express 5, Mongoose 9, Zod 4, AI SDK 7 (`ai`, `@ai-sdk/google`, `@ai-sdk/groq`, `@ai-sdk/openai`), unpdf, multer, bcryptjs, jsonwebtoken, helmet, express-rate-limit |
| AI | Gemini `gemini-3.5-flash-lite` (chat, structured output, agent) and `gemini-embedding-001` (768-d), Groq `whisper-large-v3-turbo` (speech-to-text), browser `speechSynthesis` (text-to-speech). Each can be switched with an env var (`CHAT_PROVIDER`, `EMBEDDING_PROVIDER`, `TRANSCRIPTION_PROVIDER`, `TTS_PROVIDER`). |
| Data | MongoDB Atlas · Pinecone serverless (prod) / Chroma (local) |
| Testing | `node:test` + `mongodb-memory-server` + AI SDK mock models (real HTTP, real DB, real PDF parsing) |
| Hosting | Vercel (frontend) · Render (API) |

---

## Setup (local)

Prerequisites: Node.js 22+ (24 LTS recommended), a MongoDB URI (Atlas free tier or local), a free Gemini API key (https://aistudio.google.com/apikey) and a free Groq API key (https://console.groq.com/keys). No credit card is needed for either.

```bash
# 1. API
cd rack/backend
cp .env.example .env          # then fill MONGODB_URI, JWT_SECRET, GOOGLE_GENERATIVE_AI_API_KEY, GROQ_API_KEY
# local dev without Pinecone: set VECTOR_STORE=mongo (or chroma + run `chroma run`)
npm install
npm run dev                   # http://localhost:5000/api/health

# 2. Frontend (new terminal)
cd rack/frontend
npm install
npm run dev                   # http://localhost:5173 (proxies /api to :5000)
```

**Tests:** `cd rack/backend && npm test` — 36 end-to-end tests (auth, isolation, upload validation, chunking, streaming chat + citations, honest fallback, Zod rejection, quiz scoring, voice, agent multi-step + tool failure + dashboard sync). No API key or database needed.

**Click through the UI without keys:** `cd rack/backend && npm run mock` starts the real API on an in-memory MongoDB with mock models (local testing only — never deploy it), then run the frontend as above.

### Pinecone index (once)
Easiest: put `PINECONE_API_KEY` in `backend/.env` and run `npm run pinecone:setup` in `backend`, which creates the right index for you. To do it by hand, create a **serverless** index named `studyrack` with **no integrated embedding model** (StudyRack sends its own Gemini vectors), **dimension 768** (must equal `EMBEDDING_DIMENSIONS`), **metric cosine** (AWS us-east-1 is on the free tier). The API writes each user's vectors into namespace `user_<userId>`.

## Deployment

1. **MongoDB Atlas** — create a free M0 cluster, a database user, allow `0.0.0.0/0` (Render has dynamic IPs), copy the URI.
2. **API on Render** — *New → Blueprint* and select this repo (uses `rack/render.yaml`), or a Web Service with root `rack/backend`, build `npm ci --omit=dev`, start `npm start`. Fill `MONGODB_URI`, `GOOGLE_GENERATIVE_AI_API_KEY`, `GROQ_API_KEY`, `PINECONE_API_KEY`, `CLIENT_ORIGIN` (your Vercel URL) in the dashboard.
3. **Frontend on Vercel** — import the repo, root directory `rack/frontend`, framework Vite, env `VITE_API_URL=https://<your-api>.onrender.com`. `vercel.json` rewrites all routes to `index.html` (SPA).
4. Register two accounts on the live app and put them under *Test credentials* above.

---

## Cost

**Running cost: $0.** Every model in the default setup is on a free tier that needs no credit card.

**Models chosen and why**

| Task | Model (provider) | Why |
|---|---|---|
| Chat, flashcards, quizzes, agent | `gemini-3.5-flash-lite` (Google, free tier) | Answers are constrained to retrieved text, so instruction-following, tool calling and JSON-schema output matter more than raw reasoning; Flash-Lite does all three and has the highest free-tier limits (Google retired the 2.5 models for new users). Swap with `CHAT_MODEL` (for example `gemini-3.5-flash`, or `CHAT_PROVIDER=groq` with `llama-3.3-70b-versatile`). |
| Embeddings | `gemini-embedding-001` at 768 dimensions (Google, free tier) | Strong retrieval quality; 768-d vectors are a quarter of the default size, so Pinecone storage and queries stay small. Separate document/query task types improve matching. |
| Speech-to-text | `whisper-large-v3-turbo` (Groq, free tier) | Fast Whisper; the free tier allows 20 requests/min and 2,000/day, far more than voice mode needs. |
| Text-to-speech | Browser `speechSynthesis` | Free, instant and unlimited, with no audio upload or download. Set `TTS_PROVIDER=google` or `openai` for server voices. |

**Free-tier limits instead of a bill.** The real constraint is rate limits, not money. Free tiers allow a limited number of requests per minute and per day per Google/Groq project (check the current numbers at https://ai.google.dev/gemini-api/docs/rate-limits and https://console.groq.com/docs/rate-limits). When a limit is hit, the API answers with an error and the app shows it; the per-user limit below keeps one account from using the whole quota. Note that Google may use free-tier prompts to improve its products, so don't upload private documents to the demo.

**Typical session** (upload a 50-page PDF, 15 chat questions, 1 deck, 1 quiz, 5 voice questions, 3 agent turns): about 1 embedding batch call, ~35 Gemini chat calls and 5 Whisper calls. That fits comfortably in the free daily quotas for a demo-sized user base. Pinecone, Atlas, Render and Vercel free tiers cover the rest.

**If you later switch to paid OpenAI models** (`gpt-4o-mini`, `text-embedding-3-small`, `whisper-1`, `tts-1`), the same session costs about $0.055 at list prices, or about $1.10 per active user per month at 20 sessions; server TTS is the largest share.

**Steps taken to control tokens**
1. **Top-5 chunks of ~250 tokens** each instead of whole documents in the prompt.
2. **No LLM call at all when retrieval finds nothing relevant** (honest fallback is a fixed message).
3. **History capped at the last 10 messages**; the client sends only the newest message, history is read from MongoDB.
4. `maxOutputTokens` on every call (chat 800, voice 250, structured 4000, agent 3000) and low temperature.
5. Flashcard/quiz material capped at ~12k characters (evenly sampled chunks, or only topic-relevant chunks).
6. Voice answers limited to ~80 spoken words and read aloud by the browser, so speaking costs no API calls at all.
7. Agent creates a whole plan in **one** `create_study_tasks` call (batch of up to 40) instead of one call per task; loop capped at 10 steps.
8. Embeddings batched 100 per request; vectors stored once at upload, never recomputed.
9. Per-user rate limit (20 AI requests/min) stops one account from using up the shared free-tier quota.

---

## Design decisions (Q&A notes)

- **Chunk size & overlap — 1000 / 200 characters.** ~250 tokens holds a full definition, date list or MCQ with its options; five of them fit a cheap prompt. 20 % overlap keeps sentences that straddle a boundary whole in at least one chunk. Chunks never cross pages so every citation has exactly one page.
- **Where can it hallucinate, and what was done?** (1) Model ignores sources → strict grounding rules, temperature 0.2, cite-every-sentence rule, untrusted-source instruction against prompt injection. (2) Weak retrieval → relevance threshold + "not in your material" fallback that skips the LLM. (3) Structured output inventing facts → material-only prompts + Zod validation + page cited in quiz explanations. (4) Agent claiming success → it only reports tool results; failures are shown in the UI.
- **Why did the model call this tool?** Tool descriptions state *when* to use each tool and the system prompt prescribes the order (schedule + documents → weak topics → create in one call). Arguments are visible in the UI for every call.
- **Show me User B's data as User A** → every route returns 404 (tested in `tests/api.test.js` and via the UI).
- **Raw structured output** → "Raw JSON" button on any deck or quiz (`GET /api/flashcards/:id/raw`, `GET /api/quizzes/:id/raw`).

## API reference (all under `/api`, JWT required unless noted)

| Method & path | Purpose |
|---|---|
| `POST /auth/register` · `POST /auth/login` (public) | Create account / log in → `{ token, user }` |
| `GET /auth/me` · `PATCH /auth/me` | Current user · update name / exam name / exam date |
| `GET/POST /documents` · `GET/PATCH/DELETE /documents/:id` | Library (multipart `file` upload) |
| `GET/POST /conversations` · `GET/PATCH/DELETE /conversations/:id` | Saved chats & agent sessions (PATCH = change scope) |
| `POST /chat` | Streaming RAG answer `{ conversationId, message }` |
| `POST /flashcards/generate` · `GET /flashcards` · `GET /flashcards/review-queue` · `GET /flashcards/:id(/raw)` · `POST /flashcards/:id/cards/:cardId/review` | Flashcards + spaced repetition |
| `POST /quizzes/generate` · `GET /quizzes` · `GET /quizzes/:id(/raw)` · `POST /quizzes/:id/attempts` · `GET /quizzes/attempts` · `GET /quizzes/weak-topics` · `POST/DELETE /quizzes/:id/share` | Quizzes |
| `GET /public/quizzes/:shareId` · `POST /public/quizzes/:shareId/check` (public) | Shared quiz |
| `POST /voice/transcribe` · `POST /voice/ask` · `POST /voice/speak` | Voice mode |
| `POST /agent` | Streaming tool-calling agent |
| `GET/POST /tasks` · `PATCH/DELETE /tasks/:id` | Study tasks (dashboard) |
| `GET /dashboard` · `GET /health` (public) | Overview · health check |

# Requirements checklist: M5 Final Capstone

This file checks the build against every point in the capstone brief. **Status key:** ✅ done and checked · 🟡 built, but needs your free Gemini/Groq keys, Pinecone or deploy setup to run live · ⬜ only you can do it (deploying, git history, video).

"Tests" means the backend suite (`cd backend && npm test`, 36 tests, all passing). It uses an in-memory MongoDB and mocked AI models. "UI" means a manual walkthrough in a browser against `npm run mock`.

## 1. Multi-user and auth

| Requirement | Status | Evidence |
|---|---|---|
| Passwords hashed with bcrypt | ✅ | `backend/src/models/User.js` (cost 12, pre-save hook); tests |
| JWT sign-in, session survives a refresh | ✅ | `middleware/auth.js`, `frontend/src/lib/api.js` (token store), `context/AuthContext.jsx`; UI |
| Protected routes on the frontend and backend | ✅ | `app.js` (`requireAuth` on `/api`), `components/layout/RouteGuards.jsx`; tests (401 without a token) |
| Each user sees only their own data | ✅ | Every query is scoped by `user`. Vectors use a per-user Pinecone namespace or a `user` filter. Tests and UI show a second user gets 404 for the first user's IDs and sees 0 of their items |
| Clean logout and handling of expired sessions | ✅ | `AuthContext` logout clears the token. Any 401 triggers `onUnauthorized`, which sends the user to `/login` (checked in the UI) |

## 2. RAG pipeline

| Requirement | Status | Evidence |
|---|---|---|
| PDF upload → extract → chunk → embed → vector store | ✅ / 🟡 | `routes/documents.js`, `services/{pdf,chunker,embeddings,ingest}.js`. Pinecone, Chroma and Mongo stores live in `services/vectorStore/`. Pinecone and Chroma need live keys |
| Citations showing source file and page | ✅ | `services/rag.js` `toCitations`; `components/chat/Citations.jsx`; tests and UI |
| Honest fallback when the answer isn't in the material | ✅ | `MIN_RELEVANCE` threshold plus `NOT_FOUND_MESSAGE`, with no LLM call. Tests, plus a live check that an off-topic question inside an on-topic chat returns `found: false` |
| Scope a question to one document or all documents | ✅ | `DocumentSelect` plus the `documentId` filter; tests |

## 3. Chat

| Requirement | Status | Evidence |
|---|---|---|
| Streaming with the Vercel AI SDK | ✅ | `routes/chat.js` (`createUIMessageStream`); `ChatSession.jsx` (`useChat`) |
| Memory across turns | ✅ | The last `HISTORY_LIMIT` messages go to the model. Follow-up questions are merged into the retrieval query (`isFollowUp`) |
| Saved conversations in MongoDB that reload | ✅ | `models/Conversation.js`, `routes/conversations.js`; UI (reloaded after a refresh) |
| Markdown rendering, loading and error states | ✅ | `chat/Markdown.jsx`, status parts, retry; UI |

## 4. Flashcards and quizzes

| Requirement | Status | Evidence |
|---|---|---|
| Output generated and checked against a Zod schema | ✅ | `ai/schemas.js`, `services/generate.js` (retries once, then returns 502); Raw JSON modal |
| Flashcards: flip, known/unknown, review queue | ✅ | `pages/DeckReview.jsx`, `routes/flashcards.js`; UI |
| Quizzes: at least 5 questions with answers and explanations | ✅ | `quizSchema` allows 5–15 questions |
| Attempt flow, server-side scoring, history per user | ✅ | `routes/quizzes.js`; `toAttemptView` hides the answers; tests and UI |

## 5. Voice

| Requirement | Status | Evidence |
|---|---|---|
| Record → Whisper → answer → TTS | ✅ / 🟡 | `routes/voice.js`, `hooks/useRecorder.js`, `pages/VoicePage.jsx`. Whisper runs on Groq's free tier; answers are spoken by the browser's free speech synthesis (server TTS optional). Tests use mock models; a real mic and live Groq were not tested here |
| Visible states: recording, transcribing, thinking, speaking | ✅ | `pages/Voice.jsx` |
| Graceful handling when the mic or transcription fails | ✅ | UI: a blocked mic shows a message and offers typed input. TTS failure shows an error |

## 6. Agent

| Requirement | Status | Evidence |
|---|---|---|
| At least 3 tools | ✅ | `ai/agentTools.js` has 8 tools |
| Multi-step planning that creates dated tasks | ✅ | `routes/agent.js` (`isStepCount(10)`), `create_study_tasks`; tests and UI |
| Tool calls shown to the user | ✅ | `agent/ToolCallCard.jsx` shows name, arguments, status and result |
| Dashboard can edit tasks and stays in sync | ✅ | `TasksContext`; the board refreshes when a tool changes tasks; UI |
| Recovers from tool failures | ✅ | Tools throw errors with recovery hints, the model retries. UI showed a red error card and the run continued |

## 7. Frontend quality

| Requirement | Status | Evidence |
|---|---|---|
| React with sensible use of Context | ✅ | Auth, Documents and Tasks contexts, keyed per user |
| Responsive layout | ✅ | Checked in the UI at 375 px |
| Empty, loading and error states | ✅ | `components/ui/Feedback.jsx`, used on every page |
| Polished UI at shadcn level (Tailwind) | ✅ | Tailwind v4 plus custom UI primitives |

## 8. Production

| Requirement | Status | Evidence |
|---|---|---|
| No keys in the repo | ✅ | `.gitignore` covers `.env*`; only `.env.example` files are included; secrets are `sync:false` in `render.yaml` |
| Upload validation | ✅ | MIME type, extension, `%PDF-` magic bytes, size and page limits; tests |
| Rate limiting | ✅ | `middleware/rateLimit.js` (per-user AI limit plus an auth limit) |
| README: architecture diagram, features, stack, setup, cost section | ✅ | `README.md` |
| Deployed, with a live link and test credentials in the README | ⬜ | Deploy using README › Deployment, then fill in the placeholders |
| At least 25 commits, feature branches, 3 merged PRs | ⬜ | Not done. No git history was created for you |
| Demo video | ⬜ | Record a 2–3 minute walkthrough |

## Stretch goals

| Goal | Status |
|---|---|
| Spaced repetition | ✅ Leitner boxes `[0,1,3,7,14,30]` days |
| Re-ranking / hybrid retrieval | ✅ 0.8 vector + 0.2 keyword re-rank |
| Live tool status while streaming | ✅ Transient `data-status` parts and live tool cards |
| Shareable quiz links | ✅ `/share/:shareId`, no answers exposed |
| Groundedness evaluator | ⬜ Not built |

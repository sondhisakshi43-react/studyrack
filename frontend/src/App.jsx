import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { ProtectedRoute, PublicOnlyRoute } from './components/layout/RouteGuards';
import { Spinner } from './components/ui/Feedback';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';

// code-split the heavier pages
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const LibraryPage = lazy(() => import('./pages/LibraryPage'));
const ChatPage = lazy(() => import('./pages/ChatPage'));
const FlashcardsPage = lazy(() => import('./pages/FlashcardsPage'));
const DeckReviewPage = lazy(() => import('./pages/DeckReviewPage'));
const QuizzesPage = lazy(() => import('./pages/QuizzesPage'));
const QuizTakePage = lazy(() => import('./pages/QuizTakePage'));
const VoicePage = lazy(() => import('./pages/VoicePage'));
const PlannerPage = lazy(() => import('./pages/PlannerPage'));
const SharedQuizPage = lazy(() => import('./pages/SharedQuizPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

const Loader = () => (
  <div className="flex min-h-[50vh] items-center justify-center" role="status">
    <Spinner className="h-7 w-7" />
  </div>
);

export default function App() {
  return (
    <Suspense fallback={<Loader />}>
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/share/:shareId" element={<SharedQuizPage />} />

        <Route element={<PublicOnlyRoute />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Route>

        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/library" element={<LibraryPage />} />
            <Route path="/chat" element={<ChatPage />} />
            <Route path="/chat/:conversationId" element={<ChatPage />} />
            <Route path="/flashcards" element={<FlashcardsPage />} />
            <Route path="/flashcards/review" element={<DeckReviewPage />} />
            <Route path="/flashcards/:deckId" element={<DeckReviewPage />} />
            <Route path="/quizzes" element={<QuizzesPage />} />
            <Route path="/quizzes/:quizId" element={<QuizTakePage />} />
            <Route path="/voice" element={<VoicePage />} />
            <Route path="/planner" element={<PlannerPage />} />
            <Route path="/planner/:conversationId" element={<PlannerPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
      </Routes>
    </Suspense>
  );
}

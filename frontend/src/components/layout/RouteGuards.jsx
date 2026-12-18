import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { DocumentsProvider } from '../../context/DocumentsContext';
import { TasksProvider } from '../../context/TasksContext';
import { Spinner } from '../ui/Feedback';

function FullPageLoader() {
  return (
    <div className="flex min-h-dvh items-center justify-center" role="status">
      <Spinner className="h-8 w-8" />
    </div>
  );
}

/**
 * Frontend route protection. Data providers are keyed by user id: switching
 * accounts remounts them, so user A's data can never flash on user B's screen.
 */
export function ProtectedRoute() {
  const { status, user } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <FullPageLoader />;
  if (status !== 'authenticated') return <Navigate to="/login" replace state={{ from: location }} />;
  return (
    <DocumentsProvider key={`docs-${user.id}`}>
      <TasksProvider key={`tasks-${user.id}`}>
        <Outlet />
      </TasksProvider>
    </DocumentsProvider>
  );
}

export function PublicOnlyRoute() {
  const { status } = useAuth();
  if (status === 'loading') return <FullPageLoader />;
  if (status === 'authenticated') return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';

const TasksContext = createContext(null);

/**
 * Single source of truth for study tasks on the client. The dashboard edits
 * through it and the Planner calls refresh() after every agent turn, so the
 * chat and the dashboard always show the same schedule.
 */
export function TasksProvider({ children }) {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const refresh = useCallback(async () => {
    try {
      const { tasks: list } = await api('/api/tasks');
      setTasks(list);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const sortByDate = (list) => [...list].sort((a, b) => a.date.localeCompare(b.date));

  const create = useCallback(async (input) => {
    const { task } = await api('/api/tasks', { method: 'POST', body: input });
    setTasks((prev) => sortByDate([...prev, task]));
    return task;
  }, []);

  const update = useCallback(async (id, patch) => {
    const { task } = await api(`/api/tasks/${id}`, { method: 'PATCH', body: patch });
    setTasks((prev) => sortByDate(prev.map((t) => (t.id === id ? task : t))));
    return task;
  }, []);

  const remove = useCallback(async (id) => {
    await api(`/api/tasks/${id}`, { method: 'DELETE' });
    setTasks((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const value = useMemo(
    () => ({ tasks, loading, error, refresh, create, update, remove }),
    [tasks, loading, error, refresh, create, update, remove],
  );
  return <TasksContext.Provider value={value}>{children}</TasksContext.Provider>;
}

export function useTasks() {
  const ctx = useContext(TasksContext);
  if (!ctx) throw new Error('useTasks must be used inside TasksProvider');
  return ctx;
}

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, uploadWithProgress } from '../lib/api';

const DocumentsContext = createContext(null);
export const MAX_UPLOAD_MB = 10;

/** The user's document library, shared by Library, Chat, Flashcards, Quizzes and Voice. */
export function DocumentsProvider({ children }) {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const refresh = useCallback(async () => {
    try {
      const { documents: list } = await api('/api/documents');
      setDocuments(list);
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

  // poll while anything is still being chunked/embedded
  const processing = documents.some((d) => d.status === 'processing');
  useEffect(() => {
    if (!processing) return undefined;
    const t = setInterval(refresh, 2000);
    return () => clearInterval(t);
  }, [processing, refresh]);

  const upload = useCallback(async (file, onProgress) => {
    if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) throw new Error('Only PDF files are allowed');
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) throw new Error(`File is larger than ${MAX_UPLOAD_MB} MB`);
    const form = new FormData();
    form.append('file', file);
    const { document } = await uploadWithProgress('/api/documents', form, onProgress);
    setDocuments((prev) => [document, ...prev]);
    return document;
  }, []);

  const remove = useCallback(async (id) => {
    await api(`/api/documents/${id}`, { method: 'DELETE' });
    setDocuments((prev) => prev.filter((d) => d.id !== id));
  }, []);

  const rename = useCallback(async (id, title) => {
    const { document } = await api(`/api/documents/${id}`, { method: 'PATCH', body: { title } });
    setDocuments((prev) => prev.map((d) => (d.id === id ? document : d)));
  }, []);

  const ready = useMemo(() => documents.filter((d) => d.status === 'ready'), [documents]);
  const value = useMemo(
    () => ({ documents, ready, loading, error, refresh, upload, remove, rename }),
    [documents, ready, loading, error, refresh, upload, remove, rename],
  );
  return <DocumentsContext.Provider value={value}>{children}</DocumentsContext.Provider>;
}

export function useDocuments() {
  const ctx = useContext(DocumentsContext);
  if (!ctx) throw new Error('useDocuments must be used inside DocumentsProvider');
  return ctx;
}

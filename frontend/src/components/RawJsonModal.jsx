import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Modal } from './ui/Modal';
import { Spinner, InlineError } from './ui/Feedback';

/** Shows the exact Zod-validated object the model returned, before the UI renders it. */
export function RawJsonModal({ open, onClose, path, title = 'Raw structured output' }) {
  const [state, setState] = useState({ loading: true, data: null, error: null });

  useEffect(() => {
    if (!open) return;
    setState({ loading: true, data: null, error: null });
    api(path)
      .then(({ raw }) => setState({ loading: false, data: raw, error: null }))
      .catch((err) => setState({ loading: false, data: null, error: err.message }));
  }, [open, path]);

  return (
    <Modal open={open} onClose={onClose} title={title} description="Validated against the Zod schema on the server." className="sm:max-w-2xl">
      {state.loading && <Spinner />}
      <InlineError>{state.error}</InlineError>
      {state.data && (
        <pre className="max-h-[60vh] overflow-auto rounded-lg bg-slate-900 p-4 text-xs leading-relaxed text-emerald-200">
          {JSON.stringify(state.data, null, 2)}
        </pre>
      )}
    </Modal>
  );
}

import { useDocuments } from '../context/DocumentsContext';
import { Select } from './ui/Form';

/** Scope picker: one ready document, or (optionally) all documents. */
export function DocumentSelect({ value, onChange, allowAll = true, allLabel = 'All documents', placeholder, id, disabled, className }) {
  const { ready } = useDocuments();
  return (
    <Select id={id} value={value || ''} onChange={(e) => onChange(e.target.value || null)} disabled={disabled} className={className}>
      {allowAll ? <option value="">{allLabel}</option> : <option value="">{placeholder || 'Select a document'}</option>}
      {ready.map((d) => (
        <option key={d.id} value={d.id}>
          {d.title}
        </option>
      ))}
    </Select>
  );
}

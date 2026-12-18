import { memo, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { cn } from '../../lib/utils';

/** Turns "[1]" / "[2][3]" citation markers into small numbered chips. */
function withCitationChips(children, onCite) {
  const walk = (node) => {
    if (typeof node !== 'string') return node;
    const parts = node.split(/(\[\d{1,2}\])/g);
    if (parts.length === 1) return node;
    return parts.map((p, i) => {
      const m = p.match(/^\[(\d{1,2})\]$/);
      if (!m) return p;
      return (
        <button
          key={i}
          type="button"
          onClick={() => onCite?.(Number(m[1]))}
          className="mx-0.5 inline-flex h-4.5 min-w-4.5 -translate-y-0.5 items-center justify-center rounded bg-brand-100 px-1 align-middle text-[10px] font-semibold text-brand-700 hover:bg-brand-200"
          aria-label={`Source ${m[1]}`}
        >
          {m[1]}
        </button>
      );
    });
  };
  return Array.isArray(children) ? children.map(walk) : walk(children);
}

export const Markdown = memo(function Markdown({ children, onCite, className }) {
  // stable component identities so streaming re-renders don't remount the tree
  const components = useMemo(() => {
    const cite = (Tag) =>
      function Cited({ node: _node, children: c, ...props }) {
        return <Tag {...props}>{withCitationChips(c, onCite)}</Tag>;
      };
    return { p: cite('p'), li: cite('li'), td: cite('td') };
  }, [onCite]);

  return (
    <div className={cn('prose prose-sm prose-slate max-w-none prose-p:my-2 prose-ul:my-2 prose-li:my-0.5 prose-headings:mt-3 prose-headings:mb-1.5 prose-pre:bg-slate-900', className)}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
});

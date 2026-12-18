import { BookOpenCheck, Layers, Mic, CalendarClock } from 'lucide-react';
import { Logo } from '../components/layout/Logo';

const FEATURES = [
  { icon: BookOpenCheck, text: 'Ask your syllabus PDFs anything — answers cite the page.' },
  { icon: Layers, text: 'Auto-made flashcards and MCQ mock tests with explanations.' },
  { icon: Mic, text: 'Voice tutor: speak a question, hear the answer.' },
  { icon: CalendarClock, text: 'An agent that plans your revision up to exam day.' },
];

export function AuthShell({ title, subtitle, children }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-gradient-to-br from-brand-700 via-brand-600 to-indigo-500 p-12 text-white lg:flex">
        <Logo to="/login" className="[&_span]:text-white" />
        <div>
          <h2 className="text-3xl font-bold leading-tight">Turn your notes into an exam-ready study system.</h2>
          <p className="mt-3 text-brand-100">Built for UPSC, banking, GATE and semester exam aspirants.</p>
          <ul className="mt-8 space-y-4">
            {FEATURES.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-3">
                <span className="rounded-lg bg-white/15 p-2">
                  <Icon className="h-4 w-4" aria-hidden />
                </span>
                <span className="pt-1 text-sm text-brand-50">{text}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-brand-200">Your documents are private to your account.</p>
      </div>
      <div className="flex items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-sm">
          <Logo to="/login" className="mb-8 lg:hidden" />
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
          <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AudioLines, Brain, Keyboard, Loader2, Mic, MicOff, RotateCcw, Square, Volume2, VolumeX } from 'lucide-react';
import { api } from '../lib/api';
import { useDocuments } from '../context/DocumentsContext';
import { micErrorMessage, useRecorder } from '../hooks/useRecorder';
import { cn } from '../lib/utils';
import { PageHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { EmptyState, InlineError } from '../components/ui/Feedback';
import { Field, Input } from '../components/ui/Form';
import { DocumentSelect } from '../components/DocumentSelect';
import { Citations } from '../components/chat/Citations';

const PHASES = {
  idle: { label: 'Tap the mic and ask a question', icon: Mic },
  recording: { label: 'Listening… tap to stop', icon: AudioLines },
  transcribing: { label: 'Transcribing your question…', icon: Loader2 },
  thinking: { label: 'Thinking — searching your notes…', icon: Brain },
  speaking: { label: 'Speaking the answer…', icon: Volume2 },
};

export default function VoicePage() {
  const { ready, loading: docsLoading } = useDocuments();
  const recorder = useRecorder();
  const [phase, setPhase] = useState('idle');
  const [documentId, setDocumentId] = useState(null);
  const [transcript, setTranscript] = useState('');
  const [answer, setAnswer] = useState(null);
  const [error, setError] = useState('');
  const [typed, setTyped] = useState('');
  const [showTyping, setShowTyping] = useState(false);
  const audioRef = useRef(null);
  const urlRef = useRef(null);
  const stoppingRef = useRef(false);

  const silence = () => {
    audioRef.current?.pause();
    window.speechSynthesis?.cancel();
  };

  useEffect(
    () => () => {
      silence();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  // Free text-to-speech built into the browser (no API key, no cost).
  const speakInBrowser = (text) =>
    new Promise((resolve, reject) => {
      const synth = window.speechSynthesis;
      if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
        return reject(new Error('this browser cannot read text aloud'));
      }
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'en-US';
      utterance.onend = () => resolve();
      utterance.onerror = (e) => (e.error === 'canceled' || e.error === 'interrupted' ? resolve() : reject(new Error(e.error)));
      synth.speak(utterance);
    });

  const speak = async (text, mode = 'browser') => {
    setPhase('speaking');
    if (mode === 'browser') {
      try {
        await speakInBrowser(text);
      } catch (err) {
        setError(`Could not read the answer aloud (${err.message}). The text answer is shown below.`);
      }
      setPhase('idle');
      return;
    }
    try {
      const res = await api('/api/voice/speak', { method: 'POST', body: { text }, raw: true });
      const blob = await res.blob();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = URL.createObjectURL(blob);
      const audio = new Audio(urlRef.current);
      audioRef.current = audio;
      audio.onended = () => setPhase('idle');
      audio.onerror = () => {
        setError('Could not play the audio answer — the text answer is shown below.');
        setPhase('idle');
      };
      await audio.play();
    } catch (err) {
      setError(err.name === 'NotAllowedError' ? 'Autoplay was blocked by the browser. Press "Play answer" to listen.' : `Text-to-speech failed: ${err.message}`);
      setPhase('idle');
    }
  };

  const ask = async (question) => {
    setTranscript(question);
    setPhase('thinking');
    try {
      const r = await api('/api/voice/ask', { method: 'POST', body: { question, documentId } });
      setAnswer(r);
      await speak(r.answer, r.speech);
    } catch (err) {
      setError(err.message);
      setPhase('idle');
    }
  };

  const toggleRecording = async () => {
    setError('');
    if (phase === 'recording') {
      stoppingRef.current = true;
      const blob = await recorder.stop();
      stoppingRef.current = false;
      if (!blob || blob.size < 1000) {
        setPhase('idle');
        return setError('That recording was too short. Hold on a little longer and try again.');
      }
      setPhase('transcribing');
      try {
        const form = new FormData();
        form.append('audio', blob, `question.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`);
        const { text } = await api('/api/voice/transcribe', { method: 'POST', form });
        await ask(text);
      } catch (err) {
        setError(`${err.message} You can also type your question.`);
        setShowTyping(true);
        setPhase('idle');
      }
      return;
    }
    if (phase !== 'idle') return;
    silence();
    setAnswer(null);
    setTranscript('');
    try {
      await recorder.start();
      setPhase('recording');
    } catch (err) {
      setError(micErrorMessage(err));
      setShowTyping(true);
    }
  };

  // recorder auto-stopped at the 60 s limit -> continue to transcription
  useEffect(() => {
    if (phase === 'recording' && !recorder.recording && !stoppingRef.current) toggleRecording();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recorder.recording]);

  const stopSpeaking = () => {
    silence();
    setPhase('idle');
  };

  const submitTyped = (e) => {
    e.preventDefault();
    if (!typed.trim() || phase !== 'idle') return;
    setError('');
    setAnswer(null);
    ask(typed.trim());
    setTyped('');
  };

  if (!docsLoading && !ready.length) {
    return (
      <>
        <PageHeader title="Voice tutor" />
        <EmptyState icon={Mic} title="Upload notes first" description="The voice tutor answers from your documents only." action={<Link to="/library"><Button>Go to library</Button></Link>} />
      </>
    );
  }

  const P = PHASES[phase];
  const busy = phase === 'transcribing' || phase === 'thinking';

  return (
    <>
      <PageHeader title="Voice tutor" description="Speak a question (Whisper transcribes it), hear the answer read aloud. Grounded in your notes." />
      <div className="mx-auto max-w-2xl">
        <div className="mb-8 flex flex-col items-center gap-2 sm:flex-row sm:justify-center">
          <span className="text-sm text-slate-500">Answer from</span>
          <DocumentSelect value={documentId} onChange={setDocumentId} disabled={phase !== 'idle'} className="w-64" />
        </div>

        <div className="flex flex-col items-center">
          <button
            onClick={toggleRecording}
            disabled={busy || phase === 'speaking' || !recorder.supported}
            className={cn(
              'relative flex h-32 w-32 items-center justify-center rounded-full text-white shadow-lg transition-all focus-visible:outline-4 disabled:cursor-not-allowed',
              phase === 'recording' ? 'scale-105 bg-red-500' : busy ? 'bg-slate-400' : phase === 'speaking' ? 'bg-emerald-500' : 'bg-brand-600 hover:bg-brand-700',
            )}
            aria-label={phase === 'recording' ? 'Stop recording' : 'Start recording'}
          >
            {phase === 'recording' && <span className="absolute inset-0 animate-ping rounded-full bg-red-400 opacity-40" />}
            {!recorder.supported ? <MicOff className="h-12 w-12" /> : phase === 'recording' ? <Square className="h-10 w-10" /> : <P.icon className={cn('h-12 w-12', busy && 'animate-spin')} />}
          </button>

          <div className="mt-5 flex items-center gap-2 text-sm font-medium text-slate-700" role="status" aria-live="polite">
            {!recorder.supported ? 'Recording is not supported in this browser — type your question below.' : P.label}
            {phase === 'recording' && <span className="tabular-nums text-red-600">0:{String(recorder.seconds).padStart(2, '0')} / 1:00</span>}
          </div>

          <ol className="mt-4 flex gap-2 text-xs" aria-label="Progress">
            {['recording', 'transcribing', 'thinking', 'speaking'].map((p) => (
              <li key={p} className={cn('rounded-full px-2.5 py-1 capitalize', phase === p ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500')}>{p}</li>
            ))}
          </ol>

          {phase === 'speaking' && (
            <Button variant="secondary" size="sm" className="mt-4" onClick={stopSpeaking}>
              <VolumeX className="h-4 w-4" /> Stop speaking
            </Button>
          )}
        </div>

        <InlineError className="mt-6">{error}</InlineError>

        {(showTyping || !recorder.supported) ? (
          <form onSubmit={submitTyped} className="mt-6 flex gap-2">
            <Field className="flex-1">{(id) => <Input id={id} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Type your question instead…" aria-label="Type your question" />}</Field>
            <Button type="submit" disabled={!typed.trim() || phase !== 'idle'}>Ask</Button>
          </form>
        ) : (
          <button onClick={() => setShowTyping(true)} className="mx-auto mt-6 flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
            <Keyboard className="h-4 w-4" /> Prefer typing?
          </button>
        )}

        {transcript && (
          <div className="mt-8 space-y-4">
            <div className="rounded-xl bg-brand-600 px-4 py-3 text-sm text-white">
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-200">You asked</p>
              <p className="mt-1">{transcript}</p>
            </div>
            {answer && (
              <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Answer</p>
                  {phase === 'idle' && (
                    <Button size="sm" variant="ghost" onClick={() => speak(answer.answer, answer.speech)}>
                      <RotateCcw className="h-3.5 w-3.5" /> Play answer
                    </Button>
                  )}
                </div>
                <p className="mt-1 text-sm text-slate-800">{answer.answer}</p>
                {!answer.found && <p className="mt-2 text-xs text-amber-700">Nothing relevant in your material — no answer was invented.</p>}
                <Citations citations={answer.citations} idPrefix="voice" />
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}

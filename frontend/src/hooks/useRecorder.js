import { useCallback, useEffect, useRef, useState } from 'react';

const MAX_SECONDS = 60;

function pickMimeType() {
  if (typeof MediaRecorder === 'undefined') return null;
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return types.find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
}

/** Explains getUserMedia failures in plain language. */
export function micErrorMessage(err) {
  switch (err?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Microphone access is blocked. Allow it from the lock icon in the address bar, or type your question instead.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No microphone was found on this device. You can type your question instead.';
    case 'NotReadableError':
      return 'Your microphone is being used by another app. Close it and try again.';
    default:
      return err?.message || 'Could not start recording.';
  }
}

/** MediaRecorder wrapper: start() -> stop() resolves with an audio Blob. Auto-stops after 60 s. */
export function useRecorder() {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const resolveRef = useRef(null);
  const timerRef = useRef(null);
  const lastBlobRef = useRef(null); // blob from an auto-stop, handed out by the next stop()
  const cancelledRef = useRef(false);

  const supported = typeof window !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && pickMimeType() !== null;

  const cleanup = useCallback(() => {
    clearInterval(timerRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setRecording(false);
  }, []);

  const stop = useCallback(
    () =>
      new Promise((resolve) => {
        const rec = recorderRef.current;
        if (!rec || rec.state === 'inactive') {
          const blob = lastBlobRef.current;
          lastBlobRef.current = null;
          return resolve(blob);
        }
        resolveRef.current = resolve;
        rec.stop();
      }),
    [],
  );

  const start = useCallback(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    streamRef.current = stream;
    const mimeType = pickMimeType();
    const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    chunksRef.current = [];
    rec.ondataavailable = (e) => e.data.size && chunksRef.current.push(e.data);
    rec.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
      cleanup();
      if (cancelledRef.current) return;
      if (resolveRef.current) resolveRef.current(blob);
      else lastBlobRef.current = blob; // auto-stopped at the time limit
      resolveRef.current = null;
    };
    recorderRef.current = rec;
    cancelledRef.current = false;
    lastBlobRef.current = null;
    rec.start(250);
    setSeconds(0);
    setRecording(true);
    timerRef.current = setInterval(() => {
      setSeconds((s) => {
        if (s + 1 >= MAX_SECONDS) rec.state !== 'inactive' && rec.stop();
        return s + 1;
      });
    }, 1000);
  }, [cleanup]);

  const cancel = useCallback(() => {
    cancelledRef.current = true;
    resolveRef.current = null;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
    cleanup();
  }, [cleanup]);

  useEffect(() => cancel, [cancel]);

  return { supported, recording, seconds, start, stop, cancel, maxSeconds: MAX_SECONDS };
}

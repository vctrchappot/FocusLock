import { useCallback, useEffect, useRef, useState } from 'react';
import type { DocumentSavePayload } from '../../shared/payloads';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const DEBOUNCE_MS = 500;

/** Debounced autosave with a final flush when the window is hidden or closed. */
export function useAutosave(): { state: SaveState; savedAt: number | null; schedule: (payload: DocumentSavePayload) => void } {
  const [state, setState] = useState<SaveState>('idle');
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const pending = useRef<DocumentSavePayload | null>(null);
  const timer = useRef<number | null>(null);

  const flush = useCallback((): void => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    const payload = pending.current;
    if (!payload) return;
    pending.current = null;
    setState('saving');
    window.focuslock.saveDocument(payload).then(
      () => {
        setState('saved');
        setSavedAt(Date.now());
      },
      () => setState('error'),
    );
  }, []);

  const schedule = useCallback(
    (payload: DocumentSavePayload): void => {
      pending.current = payload;
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, DEBOUNCE_MS);
    },
    [flush],
  );

  useEffect(() => {
    const onHide = (): void => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);

  return { state, savedAt, schedule };
}

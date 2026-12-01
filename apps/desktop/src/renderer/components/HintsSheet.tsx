import { Lock } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { HintsSnapshot } from '../../shared/ipc';
import { hintMessages as messages } from '../messages';
import { Sheet } from './Sheet';

export function HintsSheet({ onClose }: { onClose: () => void }) {
  const [snapshot, setSnapshot] = useState<HintsSnapshot | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;

    async function refresh() {
      try {
        const data = await window.focuslock.getHints();
        if (!active) return;
        setSnapshot(data);
        if (data.nextInMs !== null) timer = window.setTimeout(() => void refresh(), Math.max(250, data.nextInMs));
      } catch {
        if (active) setFailed(true);
      }
    }

    void refresh();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  return (
    <Sheet title={messages.title} onClose={onClose} testId="hints-sheet">
      {failed ? <p role="alert" className="text-sm text-danger">{messages.loadFailed}</p> : null}
      {snapshot ? (
        <ol className="grid gap-3" aria-live="polite">
          {snapshot.items.map((hint, index) => (
            <li key={index} className="rounded-control border border-border px-3 py-2.5">
              {hint.status === 'locked' ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Lock className="size-4 shrink-0" aria-hidden /> {messages.unlockAt(hint.afterMinutes)}
                </p>
              ) : (
                <>
                  <h3 className="break-words text-sm font-semibold">{hint.title}</h3>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm">{hint.text}</p>
                </>
              )}
            </li>
          ))}
        </ol>
      ) : failed ? null : <p role="status" className="text-sm text-muted-foreground">{messages.loading}</p>}
    </Sheet>
  );
}

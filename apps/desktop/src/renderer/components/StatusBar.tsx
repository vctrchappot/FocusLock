import { ShieldAlert } from 'lucide-react';
import type { ClipboardState } from '../../shared/ipc';
import type { LogEntry } from '../hooks/useNotices';
import { words } from '../messages';

export function StatusBar(props: {
  current: LogEntry | null;
  blockedCount: number;
  clipboard: ClipboardState;
  onShowActivity: () => void;
}): React.JSX.Element {
  const { current, clipboard } = props;
  const remaining = clipboard.budget === null ? null : Math.max(0, clipboard.budget - clipboard.wordsTransferred);
  return (
    <footer className="flex h-7 shrink-0 items-center justify-between gap-4 border-t border-border bg-background px-3 text-[12px] text-muted-foreground">
      <p
        role="status"
        aria-live="polite"
        data-testid="status-message"
        className={`min-w-0 truncate transition-colors ${current?.view.tone === 'warn' ? 'text-warning' : ''}`}
      >
        {current?.view.text ?? ''}
      </p>
      <div className="flex shrink-0 items-center gap-3">
        {remaining !== null && clipboard.budget !== null ? (
          <span data-testid="clipboard-budget" className="tabular-nums">
            Kopierbudget {remaining} / {clipboard.budget} {clipboard.budget === 1 ? 'Wort' : 'Wörter'}
          </span>
        ) : null}
        {props.blockedCount > 0 ? (
          <button
            type="button"
            onClick={props.onShowActivity}
            data-testid="blocked-count"
            title={`${words(props.blockedCount)} blockiert`}
            className="inline-flex items-center gap-1 rounded-control px-1.5 py-0.5 tabular-nums transition-colors hover:bg-muted hover:text-foreground"
          >
            <ShieldAlert className="size-3.5" strokeWidth={1.75} />
            {props.blockedCount} blockiert
          </button>
        ) : null}
      </div>
    </footer>
  );
}

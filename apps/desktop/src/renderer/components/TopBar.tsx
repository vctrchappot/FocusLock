import type { Workspace } from '@focuslock/policy-schema';
import { Bookmark, Clock, Info, Lightbulb } from 'lucide-react';
import type { Countdown } from '../hooks/useCountdown';
import { hintMessages, modeLabel, researchMessages } from '../messages';

export function TopBar(props: {
  workspace: Workspace;
  platform: string;
  countdown: Countdown | null;
  onShowHints: (() => void) | null;
  onShowResearch: () => void;
  onShowRules: () => void;
}): React.JSX.Element {
  const { workspace, countdown } = props;
  return (
    <header
      className="drag-region flex h-11 shrink-0 items-center justify-between gap-4 border-b border-border bg-background pr-3"
      // Leave room for the macOS traffic lights (hiddenInset title bar).
      style={{ paddingLeft: props.platform === 'darwin' ? 84 : 16 }}
    >
      <div className="flex min-w-0 items-baseline gap-2.5">
        <h1 className="truncate text-[13px] font-semibold tracking-tight" data-testid="assignment-title">
          {workspace.name}
        </h1>
        <span className="text-[12px] text-muted-foreground" data-testid="session-mode">
          {modeLabel[workspace.session.mode]}
        </span>
      </div>
      <div className="no-drag flex items-center gap-1">
        {countdown ? (
          <div
            className={`flex items-center gap-1.5 px-2 text-[12px] tabular-nums ${countdown.expired ? 'text-warning' : 'text-muted-foreground'}`}
            role="timer"
            aria-label="Verbleibende Zeit"
            data-testid="timer"
          >
            <Clock className="size-3.5" strokeWidth={1.75} />
            {countdown.expired ? 'Zeit abgelaufen' : countdown.label}
          </div>
        ) : null}
        {props.onShowHints ? (
          <button type="button" onClick={props.onShowHints}
            className="inline-flex h-7 items-center gap-1.5 rounded-control px-2 text-[12px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
            <Lightbulb className="size-3.5" strokeWidth={1.75} />
            {hintMessages.title}
          </button>
        ) : null}
        <button type="button" onClick={props.onShowResearch}
          className="inline-flex h-7 items-center gap-1.5 rounded-control px-2 text-[12px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
          <Bookmark className="size-3.5" strokeWidth={1.75} />
          {researchMessages.title}
        </button>
        <button
          type="button"
          onClick={props.onShowRules}
          data-testid="show-rules"
          className="inline-flex h-7 items-center gap-1.5 rounded-control px-2 text-[12px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Info className="size-3.5" strokeWidth={1.75} />
          Regeln
        </button>
      </div>
    </header>
  );
}

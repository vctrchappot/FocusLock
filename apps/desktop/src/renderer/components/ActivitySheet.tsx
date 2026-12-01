import type { LogEntry } from '../hooks/useNotices';
import { Sheet } from './Sheet';

const time = new Intl.DateTimeFormat('de-CH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export function ActivitySheet(props: { log: readonly LogEntry[]; onClose: () => void }): React.JSX.Element {
  return (
    <Sheet title="Blockierte Aktionen" onClose={props.onClose} testId="activity-sheet">
      {props.log.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">Bisher wurde nichts blockiert.</p>
      ) : (
        <ul className="divide-y divide-border">
          {props.log.map(({ notice, view }) => (
            <li key={notice.id} className="flex gap-3 py-2 text-[13px]">
              <time className="w-16 shrink-0 font-mono text-[11px] leading-5 text-muted-foreground">{time.format(notice.at)}</time>
              <span>{view.text}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 border-t border-border pt-3 text-[11px] leading-relaxed text-muted-foreground">
        Diese Liste existiert nur in dieser Sitzung auf deinem Gerät. Sie enthält keine kopierten Inhalte.
      </p>
    </Sheet>
  );
}

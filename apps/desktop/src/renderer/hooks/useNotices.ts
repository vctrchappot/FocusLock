import { useEffect, useState } from 'react';
import type { Notice } from '../../shared/ipc';
import { describeNotice, type NoticeView } from '../messages';

export interface LogEntry {
  readonly notice: Notice;
  readonly view: NoticeView;
}

const VISIBLE_MS = 9000;
const LOG_LIMIT = 100;

/** Latest message for the status bar plus a bounded log of everything that was blocked or refused. */
export function useNotices(): { current: LogEntry | null; log: readonly LogEntry[]; blockedCount: number } {
  const [current, setCurrent] = useState<LogEntry | null>(null);
  const [log, setLog] = useState<readonly LogEntry[]>([]);
  const [blockedCount, setBlockedCount] = useState(0);

  useEffect(
    () =>
      window.focuslock.onNotice((notice) => {
        const entry: LogEntry = { notice, view: describeNotice(notice) };
        // Individual blocked subresources are background noise; they are logged but do not take over the status bar.
        if (notice.kind !== 'resource-blocked') setCurrent(entry);
        if (entry.view.logged) {
          setBlockedCount((count) => count + 1);
          setLog((entries) => [entry, ...entries].slice(0, LOG_LIMIT));
        }
      }),
    [],
  );

  useEffect(() => {
    if (!current) return undefined;
    const id = window.setTimeout(() => setCurrent(null), VISIBLE_MS);
    return () => window.clearTimeout(id);
  }, [current]);

  return { current, log, blockedCount };
}

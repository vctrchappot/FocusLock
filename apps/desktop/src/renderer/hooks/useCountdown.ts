import { useEffect, useState } from 'react';

export interface Countdown {
  readonly remainingMs: number;
  readonly label: string;
  readonly expired: boolean;
}

function format(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Remaining time of the session. The start is persisted by the main process, so a restart does not reset it. */
export function useCountdown(startedAt: number, durationMinutes: number | undefined): Countdown | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (durationMinutes === undefined) return undefined;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [durationMinutes]);

  if (durationMinutes === undefined) return null;
  const remainingMs = startedAt + durationMinutes * 60_000 - now;
  return { remainingMs, label: format(remainingMs), expired: remainingMs <= 0 };
}

import type { TimedHint } from '@focuslock/policy-schema';
import type { HintState, HintsSnapshot } from '../shared/ipc';

export function hintsSnapshot(hints: readonly TimedHint[], startedAt: number, now: number): HintsSnapshot {
  const elapsed = Math.max(0, now - startedAt);
  let nextInMs: number | null = null;
  const items = hints.toSorted((a, b) => a.afterMinutes - b.afterMinutes).map((hint): HintState => {
    const remaining = hint.afterMinutes * 60_000 - elapsed;
    if (remaining <= 0) return { status: 'available', ...hint };
    nextInMs = nextInMs === null ? remaining : Math.min(nextInMs, remaining);
    return { status: 'locked', afterMinutes: hint.afterMinutes };
  });
  return { items, nextInMs };
}

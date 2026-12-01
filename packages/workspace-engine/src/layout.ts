/** Pure layout math for resizable splits, shared by the shell UI and tests. */

export const MIN_RATIO = 0.15;
export const MAX_RATIO = 0.85;

export function clampRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return 0.5;
  return Math.min(MAX_RATIO, Math.max(MIN_RATIO, ratio));
}

export interface SplitSizes {
  readonly first: number;
  readonly second: number;
}

/** Splits `total` pixels into two integer extents around a divider of `dividerSize` pixels. */
export function splitExtent(total: number, ratio: number, dividerSize: number): SplitSizes {
  const available = Math.max(0, Math.floor(total) - dividerSize);
  const first = Math.round(available * clampRatio(ratio));
  return { first, second: available - first };
}

/** New ratio after moving the divider by `deltaPx`. */
export function ratioAfterDrag(ratio: number, deltaPx: number, total: number, dividerSize: number): number {
  const available = Math.max(1, Math.floor(total) - dividerSize);
  return clampRatio(ratio + deltaPx / available);
}

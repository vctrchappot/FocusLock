/** Wall-clock time, isolated so that pages stay free of direct impure calls. */
export function currentTime(): number {
  return Date.now();
}

export const dateTime = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' });

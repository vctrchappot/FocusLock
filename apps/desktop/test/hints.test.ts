import { expect, it } from 'vitest';
import { hintsSnapshot } from '../src/main/hints';

it('returns only unlocked content and schedules the next release', () => {
  const hints = [
    { afterMinutes: 3, title: 'Vertiefung', text: 'Vergleiche zwei Quellen.' },
    { afterMinutes: 0, title: 'Einstieg', text: 'Formuliere die Frage.' },
    { afterMinutes: 1, title: 'Methode', text: 'Sortiere deine Ideen.' },
  ];
  expect(hintsSnapshot(hints, 10_000, 20_000)).toEqual({
    items: [
      { status: 'available', ...hints[1] },
      { status: 'locked', afterMinutes: 1 },
      { status: 'locked', afterMinutes: 3 },
    ],
    nextInMs: 50_000,
  });
  expect(hintsSnapshot(hints, 10_000, 70_000)).toMatchObject({
    items: [{ status: 'available' }, { status: 'available', ...hints[2] }, { status: 'locked' }],
    nextInMs: 120_000,
  });
  expect(hintsSnapshot(hints, 10_000, 0).nextInMs).toBe(60_000);
  expect(hintsSnapshot(hints, 10_000, 190_000).nextInMs).toBeNull();
});

import { expect, it } from 'vitest';
import { formatSubmission } from '../src/main/submission';

const source = {
  id: '21ac5a37-ae57-4344-8d12-047b29486f38',
  panelId: 'research',
  title: 'Geschichte\nIndustrialisierung',
  url: 'https://example.org/geschichte',
};
const unselected = {
  ...source,
  id: '133f15b7-a5f3-4987-87fc-7f8679852df4',
  title: 'Weitere Quelle',
};

it('includes only sources explicitly selected from the current session', () => {
  const saved = [source, unselected];
  expect(formatSubmission('Antwort', [], saved)).toBe('Antwort');
  expect(formatSubmission('Antwort', [source.id, source.id], saved)).toBe(
    'Antwort\n\nQuellen\n1. Geschichte Industrialisierung — https://example.org/geschichte',
  );
  expect(formatSubmission('Antwort', [source.id, 'unbekannt'], saved)).toBeNull();
  expect(formatSubmission('Antwort', [source.id], [{ ...source, url: 'https://user:secret@example.org/' }])).toBeNull();
});

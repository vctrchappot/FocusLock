import { describe, expect, it } from 'vitest';
import { exportFilename, formatSubmissionsCsv, formatSubmissionsMarkdown } from '../src/lib/submissions-export';

const SAMPLE = [
  {
    studentName: 'Lina Meier',
    panelId: 'document',
    submittedAt: '2026-10-01T09:15:00.000Z',
    body: 'Die Dampfmaschine veränderte "Fabriken", Handel und Verkehr.\n\nQuellen:\n- Wikipedia (https://de.wikipedia.org/wiki/Industrialisierung)',
  },
];

describe('formatSubmissionsCsv', () => {
  it('starts with a UTF-8 BOM and RFC-4180 quotes values', () => {
    const csv = formatSubmissionsCsv(SAMPLE);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"Name","Panel","Eingereicht","Text"\r\n');
    expect(csv).toContain('""Fabriken""');
  });

  it('neutralizes spreadsheet formula prefixes in student input', () => {
    const csv = formatSubmissionsCsv([
      { studentName: '=HYPERLINK("https://evil.example")', panelId: 'document', submittedAt: '2026-10-01T09:15:00.000Z', body: '+1+1' },
      { studentName: ' -cmd', panelId: 'document', submittedAt: '2026-10-01T09:16:00.000Z', body: '@SUM(A1:A2)' },
      { studentName: '\tcalc', panelId: 'document', submittedAt: '2026-10-01T09:17:00.000Z', body: '\r=1' },
    ]);
    expect(csv).toContain('"\'=HYPERLINK(""https://evil.example"")","document","2026-10-01T09:15:00.000Z","\'+1+1"');
    expect(csv).toContain('"\' -cmd","document","2026-10-01T09:16:00.000Z","\'@SUM(A1:A2)"');
    expect(csv).toContain('"\'\tcalc","document","2026-10-01T09:17:00.000Z","\'\r=1"');
  });
});

describe('formatSubmissionsMarkdown', () => {
  it('formats assignment metadata and submissions', () => {
    const md = formatSubmissionsMarkdown(
      { title: 'Industrialisierung', code: 'ABCDE-FGHIJ', exportedAt: new Date('2026-10-01T10:00:00.000Z') },
      SAMPLE,
    );
    expect(md).toContain('# Industrialisierung');
    expect(md).toContain('Sitzungscode: `ABCDE-FGHIJ` · Abgaben: 1');
    expect(md).toContain('## Lina Meier');
    expect(md).toContain('Die Dampfmaschine veränderte "Fabriken"');
  });

  it('flattens newlines in headings and handles empty submission lists', () => {
    const md = formatSubmissionsMarkdown(
      { title: 'Aufgabe\n# Injiziert', code: 'ABCDE-FGHIJ', exportedAt: new Date('2026-10-01T10:00:00.000Z') },
      [],
    );
    expect(md).toContain('# Aufgabe # Injiziert');
    expect(md).toContain('_Keine Abgaben vorhanden._');
  });
});

describe('exportFilename', () => {
  it('produces safe ASCII filenames with German transliteration', () => {
    expect(exportFilename('Prüfung: Industrialisierung & Größe', 'markdown')).toBe('pruefung-industrialisierung-groesse-abgaben.md');
    expect(exportFilename('  ../../../etc/passwd  ', 'csv')).toBe('etc-passwd-abgaben.csv');
    expect(exportFilename(null, 'csv')).toBe('abgaben.csv');
  });
});

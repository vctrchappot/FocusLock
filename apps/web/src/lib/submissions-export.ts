import { dateTime } from './time';

export interface ExportSubmission {
  readonly studentName: string;
  readonly panelId: string;
  readonly submittedAt: string;
  readonly body: string;
}

export interface AssignmentExportMeta {
  readonly title: string;
  readonly code: string;
  readonly exportedAt: Date;
}

export type ExportFormat = 'markdown' | 'csv';

// Neutralize cells that spreadsheet applications interpret as formulas on open.
const FORMULA_PREFIX = /^[\t\r ]*[=+\-@]|^[\t\r]/;

function csvCell(value: string): string {
  const safe = FORMULA_PREFIX.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function singleLine(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export function formatSubmissionsCsv(submissions: readonly ExportSubmission[]): string {
  const header = ['Name', 'Panel', 'Eingereicht', 'Text'].map(csvCell).join(',');
  const rows = submissions.map((entry) => [
    csvCell(entry.studentName),
    csvCell(entry.panelId),
    csvCell(entry.submittedAt),
    csvCell(entry.body),
  ].join(','));
  return `\uFEFF${[header, ...rows].join('\r\n')}\r\n`;
}

export function formatSubmissionsMarkdown(meta: AssignmentExportMeta, submissions: readonly ExportSubmission[]): string {
  const lines = [
    `# ${singleLine(meta.title) || 'Aufgabe'}`,
    '',
    `Sitzungscode: \`${singleLine(meta.code)}\` · Abgaben: ${String(submissions.length)} · Exportiert: ${dateTime.format(meta.exportedAt)}`,
  ];

  if (submissions.length === 0) {
    lines.push('', '_Keine Abgaben vorhanden._');
  } else {
    for (const entry of submissions) {
      lines.push(
        '',
        '---',
        '',
        `## ${singleLine(entry.studentName) || 'Unbenannt'}`,
        '',
        `Panel: \`${singleLine(entry.panelId)}\` · Eingereicht: ${dateTime.format(new Date(entry.submittedAt))}`,
        '',
        entry.body.replace(/\r\n?/g, '\n').trimEnd(),
      );
    }
  }

  return `${lines.join('\n')}\n`;
}

export function exportFilename(label: string | null, format: ExportFormat): string {
  const slug = (label ?? '')
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  const ext = format === 'csv' ? 'csv' : 'md';
  return slug ? `${slug}-abgaben.${ext}` : `abgaben.${ext}`;
}

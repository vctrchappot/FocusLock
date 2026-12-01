import type { ConfigIssue } from '@focuslock/policy-schema';
import type { WorkspaceWarning } from '@focuslock/workspace-engine';

const WARNINGS: Record<WorkspaceWarning['code'], string> = {
  'insecure-http-origin': 'Diese Quelle nutzt unverschlüsseltes HTTP. Inhalte können unterwegs verändert werden.',
  'wildcard-origin': 'Diese Regel erlaubt alle Subdomains. Dazu können auch Seiten gehören, die Nutzer selbst befüllen.',
  'devtools-enabled': 'Mit Entwicklerwerkzeugen lassen sich Seiten untersuchen und Einschränkungen auf Seitenebene umgehen.',
  'websocket-allowed': 'WebSockets erlauben dauerhafte Verbindungen zu dieser Quelle.',
  'subframe-allowed': 'Eingebettete Frames dieser Quelle können Inhalte außerhalb der Navigationsfreigaben zeigen.',
  'no-session-budget': 'Ohne Budget kann Text Wort für Wort ohne Obergrenze übernommen werden.',
  'os-clipboard-not-enforceable': 'Die Zwischenablage-Regeln gelten nur innerhalb dieses Clients. Andere Programme und Geräte lassen sich nicht kontrollieren.',
  'external-dependencies-may-break': 'Externe Seiten laden oft Inhalte von weiteren Hosts (CDNs, Anmeldung, Statistik). Teste jede Quelle im Client.',
};

export function warningText(warning: WorkspaceWarning): string {
  return WARNINGS[warning.code];
}

const FIELD_LABELS: ReadonlyArray<readonly [RegExp, (m: RegExpExecArray) => string]> = [
  [/^name$/, () => 'Name'],
  [/^description$/, () => 'Beschreibung'],
  [/^hints\.(\d+)\.title$/, (m) => `Hinweis ${Number(m[1]) + 1}: Titel`],
  [/^hints\.(\d+)\.text$/, (m) => `Hinweis ${Number(m[1]) + 1}: Text`],
  [/^hints\.(\d+)\.afterMinutes$/, (m) => `Hinweis ${Number(m[1]) + 1}: Freigabeminute`],
  [/^hints$/, () => 'Zeitgesteuerte Hinweise'],
  [/^layout\.initialRatio$/, () => 'Verhältnis der Bereiche'],
  [/^panels\.(\d+)\.url$/, (m) => `Panel ${Number(m[1]) + 1}: Adresse`],
  [/^panels\.(\d+)\.title$/, (m) => `Panel ${Number(m[1]) + 1}: Titel`],
  [/^panels\.(\d+)\.id$/, (m) => `Panel ${Number(m[1]) + 1}: Kennung`],
  [/^panels$/, () => 'Panels'],
  [/^policy\.network\.navigation\.(\d+)\.origin$/, (m) => `Navigationsregel ${Number(m[1]) + 1}: Quelle`],
  [/^policy\.network\.navigation\.(\d+)\.paths/, (m) => `Navigationsregel ${Number(m[1]) + 1}: Pfade`],
  [/^policy\.network\.resources\.(\d+)\.origin$/, (m) => `Ressourcenregel ${Number(m[1]) + 1}: Quelle`],
  [/^policy\.network\.resources\.(\d+)\.paths/, (m) => `Ressourcenregel ${Number(m[1]) + 1}: Pfade`],
  [/^policy\.clipboard\.sourceToEditor/, () => 'Quelle → Dokument'],
  [/^policy\.clipboard\.editorToEditor/, () => 'Dokument → Dokument'],
  [/^policy\.clipboard\.sessionBudget/, () => 'Budget'],
  [/^session\.durationMinutes$/, () => 'Dauer'],
];

/** Teacher-facing text for a validation issue. The technical detail is appended because it is precise. */
export function issueText(issue: ConfigIssue): string {
  for (const [pattern, label] of FIELD_LABELS) {
    const match = pattern.exec(issue.path);
    if (match) return `${label(match)}: ${translateMessage(issue.message)}`;
  }
  return `${issue.path || 'Konfiguration'}: ${translateMessage(issue.message)}`;
}

function translateMessage(message: string): string {
  if (/not permitted by policy\.network\.navigation/.test(message)) return 'Die Start-Adresse ist durch keine Navigationsregel freigegeben.';
  if (/^Invalid URL/i.test(message) || /Invalid input/i.test(message)) return 'Ungültige Eingabe.';
  if (/Too small|at least 1 character/i.test(message)) return 'Darf nicht leer sein.';
  if (/Duplicate panel id/.test(message)) return 'Kennung ist doppelt vergeben.';
  if (/requires exactly/.test(message)) return 'Die Anzahl der Panels passt nicht zum Layout.';
  if (/Expected "http\(s\):\/\/host/.test(message)) return 'Erwartet wird zum Beispiel https://de.wikipedia.org oder https://*.beispiel.de (ohne Pfad).';
  if (/Expected an absolute path/.test(message)) return 'Pfade beginnen mit "/" (zum Beispiel /wiki/*; "**" nur am Ende).';
  return message;
}

/** Inline field errors by config path (first issue wins). */
export function issuesByPath(issues: readonly ConfigIssue[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const issue of issues) if (!map.has(issue.path)) map.set(issue.path, translateMessage(issue.message));
  return map;
}

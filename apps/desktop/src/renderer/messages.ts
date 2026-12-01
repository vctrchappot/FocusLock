/**
 * All user-facing text (German). Policy engines return codes, never prose; this module is the
 * single place that turns codes into sentences students and teachers can understand.
 */
import type { NetworkReason } from '@focuslock/policy-engine';
import type { Workspace } from '@focuslock/policy-schema';
import type { ClipboardOutcome, Notice } from '../shared/ipc';

export type Tone = 'info' | 'warn';

export interface NoticeView {
  readonly tone: Tone;
  readonly text: string;
  /** Whether the entry belongs in the activity log (things that were blocked or refused). */
  readonly logged: boolean;
}

const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;
export const words = (count: number): string => plural(count, 'Wort', 'Wörter');

const networkReason: Record<NetworkReason, (host: string) => string> = {
  'no-matching-rule': (host) => `${host} ist in diesem Auftrag nicht freigegeben.`,
  'denied-by-rule': (host) => `${host} ist in diesem Auftrag gesperrt.`,
  'scheme-not-allowed': () => 'Dieser Adresstyp ist nicht erlaubt.',
  'credentials-in-url': () => 'Adressen mit Zugangsdaten sind nicht erlaubt.',
  'upload-blocked': () => 'Dateien hochladen ist in diesem Auftrag nicht erlaubt.',
  'invalid-url': () => 'Diese Adresse ist ungültig.',
  'allowed-by-rule': () => 'Erlaubt.',
  'allowed-passive-data-url': () => 'Erlaubt.',
};

function clipboardRefusal(outcome: ClipboardOutcome): string {
  switch (outcome.reason) {
    case 'disabled':
      return outcome.origin === 'editor'
        ? 'Auch eigener Text lässt sich in diesem Auftrag nicht kopieren oder verschieben.'
        : 'Kopieren aus Quellen ist in diesem Auftrag nicht erlaubt.';
    case 'empty':
      return 'Es ist nichts markiert.';
    case 'word-limit-exceeded':
      return `Zu viel markiert: pro Kopiervorgang ${plural(outcome.limit ?? 1, 'Wort', 'Wörter')} erlaubt, markiert sind ${outcome.words}.`;
    case 'character-limit-exceeded':
      return `Zu viel markiert: höchstens ${outcome.limit ?? 0} Zeichen pro Kopiervorgang erlaubt.`;
    case 'text-too-long':
      return 'Die Markierung ist zu lang für einen einzelnen Kopiervorgang.';
    case 'budget-exhausted':
      return outcome.budgetRemaining === 0
        ? 'Dein Kopierbudget ist aufgebraucht.'
        : `Dein Kopierbudget reicht nicht aus: noch ${words(outcome.budgetRemaining ?? 0)} übrig.`;
    case 'empty-clipboard':
      return 'Die Zwischenablage ist leer. Markiere zuerst ein Wort in der Quelle und kopiere es.';
    case 'allowed':
      return '';
  }
}

export function describeNotice(notice: Notice): NoticeView {
  switch (notice.kind) {
    case 'navigation-blocked':
      return { tone: 'warn', logged: true, text: `Seite blockiert. ${networkReason[notice.reason](notice.host ?? 'Diese Seite')}` };
    case 'resource-blocked':
      return { tone: 'warn', logged: true, text: `Ein Teil der Seite wurde nicht geladen (${notice.host ?? 'unbekannt'}).` };
    case 'popup-blocked':
      return { tone: 'warn', logged: true, text: 'Neue Fenster und Tabs sind in diesem Auftrag deaktiviert.' };
    case 'permission-denied':
      return { tone: 'warn', logged: true, text: `Zugriff auf „${notice.permission}“ ist in diesem Auftrag nicht erlaubt.` };
    case 'download-blocked':
      return { tone: 'warn', logged: true, text: 'Downloads sind in diesem Auftrag deaktiviert.' };
    case 'external-input-blocked':
      return {
        tone: 'warn',
        logged: true,
        text:
          notice.input === 'paste'
            ? 'Einfügen ist hier deaktiviert. Übernimm Text über Kopieren und Einfügen im Dokument.'
            : notice.input === 'burst'
              ? 'Grosse Texteingaben in einem Schritt sind deaktiviert. Schreibe den Text selbst oder nutze die erlaubte Zwischenablage.'
              : 'Ziehen und Ablegen von Inhalten aus anderen Quellen ist deaktiviert.',
      };
    case 'clipboard-copy':
      return notice.outcome.allowed
        ? { tone: 'info', logged: false, text: `Kopiert: ${words(notice.outcome.words)}. Füge es im Dokument mit Einfügen ein.` }
        : { tone: 'warn', logged: true, text: clipboardRefusal(notice.outcome) };
    case 'clipboard-paste': {
      const { outcome } = notice;
      if (!outcome.allowed) return { tone: 'warn', logged: true, text: clipboardRefusal(outcome) };
      const rest = outcome.budgetRemaining === undefined ? '' : ` Restbudget: ${words(outcome.budgetRemaining)}.`;
      return { tone: 'info', logged: false, text: `Eingefügt: ${words(outcome.words)}.${rest}` };
    }
  }
}

export const modeLabel: Record<Workspace['session']['mode'], string> = {
  guided: 'Geführt',
  focused: 'Fokussiert',
};

export interface RuleSection {
  readonly title: string;
  readonly lines: readonly string[];
}

/** Plain-language summary of what applies in this workspace, shown to the student. */
export function describeRules(workspace: Workspace): RuleSection[] {
  const { network, clipboard, browser } = workspace.policy;

  const sites = network.navigation.filter((rule) => rule.effect === 'allow').map((rule) => {
    const host = rule.origin.replace(/^https?:\/\//, '');
    return rule.paths ? `${host}${rule.paths.length === 1 ? rule.paths[0] : ` (${rule.paths.join(', ')})`}` : host;
  });

  const transfer = clipboard.sourceToEditor;
  const fromSources =
    transfer.mode === 'disabled'
      ? 'Aus Quellen kannst du keinen Text übernehmen.'
      : transfer.mode === 'unrestricted'
        ? 'Aus Quellen kannst du Text frei übernehmen.'
        : transfer.mode === 'word-limit'
          ? `Aus Quellen darfst du pro Kopiervorgang höchstens ${words(transfer.maxWords)} übernehmen.`
          : `Aus Quellen darfst du pro Kopiervorgang höchstens ${transfer.maxCharacters} Zeichen übernehmen.`;
  const ownText =
    clipboard.editorToEditor.mode === 'disabled'
      ? 'Auch eigener Text lässt sich nicht kopieren oder verschieben.'
      : 'Eigenen Text kannst du im Dokument frei kopieren und verschieben.';

  return [
    { title: 'Erlaubte Seiten', lines: sites.length > 0 ? sites : ['Keine Seiten freigegeben.'] },
    {
      title: 'Zwischenablage',
      lines: [
        fromSources,
        ...(clipboard.sessionBudget ? [`Insgesamt darfst du höchstens ${words(clipboard.sessionBudget.words)} aus Quellen einfügen.`] : []),
        ownText,
        'Inhalte aus anderen Programmen können nicht eingefügt werden.',
      ],
    },
    {
      title: 'Browser',
      lines: [
        'Keine neuen Fenster oder Tabs.',
        'Keine Downloads und kein Hochladen von Dateien.',
        browser.devTools ? 'Entwicklerwerkzeuge sind erlaubt.' : 'Keine Entwicklerwerkzeuge und keine Erweiterungen.',
        'Kamera, Mikrofon, Standort und Benachrichtigungen sind gesperrt.',
      ],
    },
    {
      title: 'Deine Daten',
      lines: [
        'Dein Entwurf und deine Recherche bleiben auf diesem Gerät. Beim Abgeben werden der Text, dein angegebener Name und ausgewählte Quellen übertragen.',
        'FocusLock zeichnet weder Bildschirm noch Tastatureingaben noch kopierte Inhalte auf.',
        'FocusLock speichert den Startzeitpunkt und zählt übernommene Wörter für das Kopierbudget.',
      ],
    },
    {
      title: 'Grenzen',
      lines: ['Diese Regeln gelten nur innerhalb von FocusLock. Andere Programme und Geräte kann FocusLock nicht kontrollieren.'],
    },
  ];
}

export const joinMessages = {
  title: 'Arbeitsbereich beitreten',
  code: 'Sitzungscode',
  submit: 'Beitreten',
  pending: 'Sitzung wird geprüft …',
  errors: {
    unavailable: 'Die Sitzung konnte nicht geladen werden. Prüfe die Verbindung und versuche es erneut.',
    'invalid-code': 'Gib einen gültigen zehnstelligen Sitzungscode ein.',
    code_not_found: 'Dieser Sitzungscode wurde nicht gefunden.',
    code_revoked: 'Dieser Sitzungscode wurde widerrufen.',
    code_expired: 'Dieser Sitzungscode ist abgelaufen.',
    client_limit_reached: 'Die maximale Anzahl Geräte für diese Sitzung ist erreicht.',
    'invalid-policy': 'Die Konfiguration der Sitzung konnte nicht verifiziert werden.',
  },
};

export const submissionMessages = {
  open: 'Dokument abgeben',
  name: 'Name für die Abgabe',
  confirm: 'Text verbindlich abgeben',
  sending: 'Wird abgegeben …',
  submitted: 'Dokument abgegeben',
  empty: 'Schreibe zuerst etwas in das Dokument.',
  unavailable: 'Die Abgabe konnte nicht bestätigt werden. Versuche es erneut.',
  submission_closed: 'Die Aufgabe ist für neue Abgaben geschlossen.',
  invalid_submission: 'Die Abgabe ist leer oder zu gross. Prüfe den Text und den Namen.',
  sources: 'Quellen beifügen (optional)',
  loadingSources: 'Gespeicherte Quellen werden geladen …',
  loadSourcesFailed: 'Die Quellen konnten nicht geladen werden. Du kannst den Text abgeben oder das Formular erneut öffnen.',
  sources_unavailable: 'Die Quellenauswahl hat sich geändert. Prüfe sie vor der Abgabe.',
};

export const researchMessages = {
  title: 'Recherche',
  note: 'Recherche-Notizen',
  save: 'Notizen speichern',
  saved: 'Lokal gespeichert',
  unsaved: 'Ungespeicherte Änderungen',
  sources: 'Quellen',
  add: (host: string, title: string) => `Quelle merken: ${title.trim().slice(0, 80) || host}`,
  noSources: 'Noch keine Quellen gespeichert.',
  open: 'Öffnen',
  remove: 'Entfernen',
  openSource: (title: string) => `Quelle öffnen: ${title}`,
  removeSource: (title: string) => `Quelle entfernen: ${title}`,
  loading: 'Recherche wird geladen …',
  loadFailed: 'Die Recherche konnte nicht geladen werden.',
  saveFailed: 'Die Änderungen konnten nicht gespeichert werden.',
  openFailed: 'Diese Quelle kann im aktuellen Arbeitsbereich nicht geöffnet werden.',
  'source-unavailable': 'Die aktuelle Seite kann nicht als Quelle gespeichert werden.',
  'source-limit': 'Für diese Sitzung sind bereits 50 Quellen gespeichert.',
};

export const hintMessages = {
  title: 'Hinweise',
  unlockAt: (minutes: number) => `Verfügbar ab Minute ${minutes}`,
  loading: 'Hinweise werden geladen …',
  loadFailed: 'Die Hinweise konnten nicht geladen werden.',
};

export const clientConfigError = 'Die Verbindungseinstellungen dieses Clients fehlen oder sind ungültig. Bitte wende dich an die Person, die FocusLock eingerichtet hat.';

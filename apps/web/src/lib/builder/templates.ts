import { emptyModel, type DraftModel, type RuleModel } from './model';

export interface BuiltInTemplate {
  readonly key: string;
  readonly name: string;
  readonly description: string;
  readonly build: () => DraftModel;
}

const allow = (origin: string, paths: string[] = []): RuleModel => ({ effect: 'allow', origin, paths, resourceTypes: [], rest: {} });

export const BUILT_IN_TEMPLATES: readonly BuiltInTemplate[] = [
  {
    key: 'blank',
    name: 'Leerer Arbeitsbereich',
    description: 'Nur ein Dokument, kein Internetzugriff. Ausgangspunkt für alles Eigene.',
    build: () => ({ ...emptyModel(), name: 'Neuer Arbeitsbereich' }),
  },
  {
    key: 'writing',
    name: 'Schreiben ohne Quellen',
    description: 'Ein Dokument im Vollbild, ohne Internet. Für Aufsätze und Klausurvorbereitung aus dem Kopf.',
    build: () => ({ ...emptyModel(), name: 'Schreiben ohne Quellen', session: { mode: 'focused', durationMinutes: 45 } }),
  },
  {
    key: 'wikipedia-research',
    name: 'Recherche mit Wikipedia',
    description: 'Wikipedia links, Dokument rechts. Aus der Quelle lässt sich pro Vorgang nur ein Wort übernehmen, insgesamt höchstens 50.',
    build: () => ({
      ...emptyModel(),
      name: 'Recherche mit Wikipedia',
      description: 'Recherchiere und fasse die wichtigsten Erkenntnisse in eigenen Worten zusammen.',
      layout: { type: 'horizontal-split', resizable: true, initialRatio: 0.5 },
      panels: [
        { id: 'research', type: 'website', title: 'Wikipedia', url: 'https://de.wikipedia.org/wiki/Wikipedia:Hauptseite' },
        { id: 'document', type: 'document', title: 'Dokument', url: '' },
      ],
      navigation: [allow('https://de.wikipedia.org', ['/wiki/*'])],
      resources: [allow('https://de.wikipedia.org'), allow('https://upload.wikimedia.org'), allow('https://thumb.wikimedia.org')],
      clipboard: {
        sourceToEditor: { mode: 'word-limit', limit: 1 },
        editorToEditor: { mode: 'unrestricted', limit: 100 },
        budgetEnabled: true,
        budgetWords: 50,
      },
      session: { mode: 'focused', durationMinutes: 45 },
    }),
  },
  {
    key: 'read-and-write',
    name: 'Lesen und in eigenen Worten schreiben',
    description: 'Eine freigegebene Seite und ein Dokument untereinander. Aus der Quelle kann nichts übernommen werden.',
    build: () => ({
      ...emptyModel(),
      name: 'Lesen und in eigenen Worten schreiben',
      layout: { type: 'vertical-split', resizable: true, initialRatio: 0.55 },
      panels: [
        { id: 'source', type: 'website', title: 'Quelle', url: 'https://de.wikipedia.org/wiki/Wikipedia:Hauptseite' },
        { id: 'document', type: 'document', title: 'Dokument', url: '' },
      ],
      navigation: [allow('https://de.wikipedia.org', ['/wiki/*'])],
      resources: [allow('https://de.wikipedia.org'), allow('https://upload.wikimedia.org'), allow('https://thumb.wikimedia.org')],
      session: { mode: 'focused', durationMinutes: 30 },
    }),
  },
];

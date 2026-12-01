/**
 * The builder edits this flat, form-friendly model. It converts to and from the real workspace
 * configuration, which stays the single source of truth for what is valid (policy-schema). Rule fields the
 * form does not expose (id, query, methods) are carried in `rest` so that editing never drops them.
 */
import { MAX_TIMED_HINTS, type TimedHint } from '@focuslock/policy-schema';

export type TransferMode = 'disabled' | 'unrestricted' | 'word-limit' | 'character-limit';
export type LayoutType = 'single' | 'horizontal-split' | 'vertical-split';

export interface RuleModel {
  effect: 'allow' | 'deny';
  origin: string;
  paths: string[];
  resourceTypes: string[];
  rest: Record<string, unknown>;
}

export interface TransferModel {
  mode: TransferMode;
  /** Words or characters, depending on the mode. Kept while another mode is selected. */
  limit: number;
}

export interface PanelModel {
  id: string;
  type: 'website' | 'document';
  title: string;
  url: string;
}

export interface HintModel extends Omit<TimedHint, 'afterMinutes'> {
  id: string;
  afterMinutes: number | null;
}

export interface DraftModel {
  name: string;
  description: string;
  hints: HintModel[];
  layout: { type: LayoutType; resizable: boolean; initialRatio: number };
  panels: PanelModel[];
  navigation: RuleModel[];
  resources: RuleModel[];
  clipboard: { sourceToEditor: TransferModel; editorToEditor: TransferModel; budgetEnabled: boolean; budgetWords: number };
  devTools: boolean;
  fullscreen: boolean;
  pointerLock: boolean;
  session: { mode: 'guided' | 'focused'; durationMinutes: number | null };
}

export const PANEL_COUNT: Record<LayoutType, number> = { single: 1, 'horizontal-split': 2, 'vertical-split': 2 };

export function emptyModel(): DraftModel {
  return {
    name: 'Neuer Arbeitsbereich',
    description: '',
    hints: [],
    layout: { type: 'single', resizable: true, initialRatio: 0.5 },
    panels: [{ id: 'document', type: 'document', title: 'Dokument', url: '' }],
    navigation: [],
    resources: [],
    clipboard: {
      sourceToEditor: { mode: 'disabled', limit: 1 },
      editorToEditor: { mode: 'unrestricted', limit: 100 },
      budgetEnabled: false,
      budgetWords: 50,
    },
    devTools: false,
    fullscreen: false,
    pointerLock: false,
    session: { mode: 'focused', durationMinutes: null },
  };
}

function ruleToConfig(rule: RuleModel, resource: boolean): Record<string, unknown> {
  const out: Record<string, unknown> = { ...rule.rest, effect: rule.effect, origin: rule.origin.trim() };
  const paths = rule.paths.map((p) => p.trim()).filter(Boolean);
  if (paths.length > 0) out.paths = paths;
  if (resource && rule.resourceTypes.length > 0) out.resourceTypes = rule.resourceTypes;
  return out;
}

function transferToConfig(transfer: TransferModel): Record<string, unknown> {
  switch (transfer.mode) {
    case 'word-limit':
      return { mode: 'word-limit', maxWords: transfer.limit };
    case 'character-limit':
      return { mode: 'character-limit', maxCharacters: transfer.limit };
    default:
      return { mode: transfer.mode };
  }
}

/** Builds the workspace configuration. Not necessarily valid: validation is the schema's job. */
export function modelToConfig(model: DraftModel, id: string): Record<string, unknown> {
  const config: Record<string, unknown> = {
    schemaVersion: 1,
    id,
    name: model.name.trim(),
    layout: { type: model.layout.type, resizable: model.layout.resizable, initialRatio: model.layout.initialRatio },
    panels: model.panels.map((panel) =>
      panel.type === 'website'
        ? { id: panel.id, type: 'website', title: panel.title.trim(), url: panel.url.trim() }
        : { id: panel.id, type: 'document', title: panel.title.trim() },
    ),
    policy: {
      defaultAction: 'deny',
      network: {
        navigation: model.navigation.map((rule) => ruleToConfig(rule, false)),
        resources: model.resources.map((rule) => ruleToConfig(rule, true)),
      },
      clipboard: {
        sourceToEditor: transferToConfig(model.clipboard.sourceToEditor),
        editorToEditor: transferToConfig(model.clipboard.editorToEditor),
        ...(model.clipboard.budgetEnabled ? { sessionBudget: { words: model.clipboard.budgetWords } } : {}),
      },
      browser: {
        devTools: model.devTools,
        permissions: { allow: [...(model.fullscreen ? ['fullscreen'] : []), ...(model.pointerLock ? ['pointerLock'] : [])] },
      },
    },
    session: { mode: model.session.mode, ...(model.session.durationMinutes ? { durationMinutes: model.session.durationMinutes } : {}) },
  };
  if (model.hints.length) {
    config.hints = model.hints.map(({ afterMinutes, title, text }) => ({ afterMinutes, title: title.trim(), text: text.trim() }));
  }
  const description = model.description.trim();
  if (description) config.description = description;
  return config;
}

// ---------------------------------------------------------------------------------------------
// Lenient reading. Stored drafts may be incomplete or imported; anything unusable falls back to defaults.
// ---------------------------------------------------------------------------------------------

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const str = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : fallback);
const num = (value: unknown, fallback: number): number => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const strings = (value: unknown): string[] => list(value).filter((v): v is string => typeof v === 'string');

function readRule(value: unknown): RuleModel {
  const raw = isRecord(value) ? value : {};
  const { effect, origin, paths, resourceTypes, ...rest } = raw;
  return { effect: effect === 'deny' ? 'deny' : 'allow', origin: str(origin), paths: strings(paths), resourceTypes: strings(resourceTypes), rest };
}

function readTransfer(value: unknown, fallback: TransferModel): TransferModel {
  if (!isRecord(value)) return fallback;
  switch (value.mode) {
    case 'disabled':
    case 'unrestricted':
      return { mode: value.mode, limit: fallback.limit };
    case 'word-limit':
      return { mode: 'word-limit', limit: num(value.maxWords, fallback.limit) };
    case 'character-limit':
      return { mode: 'character-limit', limit: num(value.maxCharacters, fallback.limit) };
    default:
      return fallback;
  }
}

export function configToModel(config: unknown): DraftModel {
  const base = emptyModel();
  if (!isRecord(config)) return base;
  const layout = isRecord(config.layout) ? config.layout : {};
  const policy = isRecord(config.policy) ? config.policy : {};
  const network = isRecord(policy.network) ? policy.network : {};
  const clipboard = isRecord(policy.clipboard) ? policy.clipboard : {};
  const browser = isRecord(policy.browser) ? policy.browser : {};
  const permissions = isRecord(browser.permissions) ? strings(browser.permissions.allow) : [];
  const session = isRecord(config.session) ? config.session : {};
  const budget = isRecord(clipboard.sessionBudget) ? clipboard.sessionBudget : undefined;

  const layoutType: LayoutType = layout.type === 'horizontal-split' || layout.type === 'vertical-split' ? layout.type : 'single';
  const panels: PanelModel[] = list(config.panels).flatMap((raw): PanelModel[] => {
    if (!isRecord(raw)) return [];
    const type = raw.type === 'website' ? 'website' : 'document';
    return [{ id: str(raw.id, type), type, title: str(raw.title), url: str(raw.url) }];
  });

  return {
    name: str(config.name, base.name),
    description: str(config.description),
    hints: list(config.hints).slice(0, MAX_TIMED_HINTS).map((value, index) => {
      const hint = isRecord(value) ? value : {};
      return {
        id: `import-${index}`,
        afterMinutes: typeof hint.afterMinutes === 'number' && Number.isFinite(hint.afterMinutes) ? hint.afterMinutes : null,
        title: str(hint.title),
        text: str(hint.text),
      };
    }),
    layout: { type: layoutType, resizable: layout.resizable !== false, initialRatio: num(layout.initialRatio, 0.5) },
    panels: panels.length > 0 ? panels : base.panels,
    navigation: list(network.navigation).map(readRule),
    resources: list(network.resources).map(readRule),
    clipboard: {
      sourceToEditor: readTransfer(clipboard.sourceToEditor, base.clipboard.sourceToEditor),
      editorToEditor: readTransfer(clipboard.editorToEditor, base.clipboard.editorToEditor),
      budgetEnabled: budget !== undefined,
      budgetWords: budget ? num(budget.words, base.clipboard.budgetWords) : base.clipboard.budgetWords,
    },
    devTools: browser.devTools === true,
    fullscreen: permissions.includes('fullscreen'),
    pointerLock: permissions.includes('pointerLock'),
    session: { mode: session.mode === 'guided' ? 'guided' : 'focused', durationMinutes: typeof session.durationMinutes === 'number' ? session.durationMinutes : null },
  };
}

// ---------------------------------------------------------------------------------------------
// Structural edits that must keep the model consistent with the layout.
// ---------------------------------------------------------------------------------------------

function freshPanelId(taken: ReadonlySet<string>, wanted: string): string {
  if (!taken.has(wanted)) return wanted;
  for (let n = 2; ; n += 1) if (!taken.has(`${wanted}-${n}`)) return `${wanted}-${n}`;
}

/** Changes the layout and adds or removes the second panel accordingly. */
export function withLayoutType(model: DraftModel, type: LayoutType): DraftModel {
  const wanted = PANEL_COUNT[type];
  let panels = model.panels.slice(0, wanted);
  if (panels.length < wanted) {
    const taken = new Set(panels.map((p) => p.id));
    const hasWebsite = panels.some((p) => p.type === 'website');
    const next: PanelModel = hasWebsite
      ? { id: freshPanelId(taken, 'document'), type: 'document', title: 'Dokument', url: '' }
      : { id: freshPanelId(taken, 'research'), type: 'website', title: 'Quelle', url: '' };
    panels = [...panels, next];
  }
  return { ...model, layout: { ...model.layout, type }, panels };
}

/** Switches a panel between website and document, keeping ids unique and sensible. */
export function withPanelType(model: DraftModel, index: number, type: PanelModel['type']): DraftModel {
  const panel = model.panels[index];
  if (!panel || panel.type === type) return model;
  const taken = new Set(model.panels.filter((_, i) => i !== index).map((p) => p.id));
  const next: PanelModel =
    type === 'website'
      ? { id: freshPanelId(taken, 'research'), type, title: panel.title || 'Quelle', url: panel.url }
      : { id: freshPanelId(taken, 'document'), type, title: panel.title || 'Dokument', url: '' };
  return { ...model, panels: model.panels.map((p, i) => (i === index ? next : p)) };
}

/** Origin (scheme + host + port) of a URL, or null when it is not an http(s) URL. */
export function originOf(url: string): string | null {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.origin : null;
  } catch {
    return null;
  }
}

/**
 * Adds navigation and resource rules for the origins of all website panels that are not covered yet.
 * Returns the model unchanged when nothing is missing.
 */
export function withPanelOriginsAllowed(model: DraftModel): DraftModel {
  const origins = [...new Set(model.panels.filter((p) => p.type === 'website').map((p) => originOf(p.url)).filter((o): o is string => o !== null))];
  const missing = (rules: RuleModel[], origin: string) => !rules.some((r) => r.effect === 'allow' && r.origin === origin && r.paths.length === 0);
  const newRule = (origin: string): RuleModel => ({ effect: 'allow', origin, paths: [], resourceTypes: [], rest: {} });
  const navigation = [...model.navigation, ...origins.filter((o) => missing(model.navigation, o)).map(newRule)];
  const resources = [...model.resources, ...origins.filter((o) => missing(model.resources, o)).map(newRule)];
  if (navigation.length === model.navigation.length && resources.length === model.resources.length) return model;
  return { ...model, navigation, resources };
}

/**
 * Adds a single allow rule for `origin` to navigation or resources if an equivalent origin-wide
 * allow rule is not already present. Returns the model unchanged when already covered.
 */
export function withOriginAllowed(model: DraftModel, kind: 'navigation' | 'resource', origin: string): DraftModel {
  const target = kind === 'navigation' ? model.navigation : model.resources;
  if (target.some((r) => r.effect === 'allow' && r.origin === origin && r.paths.length === 0 && (kind === 'navigation' || r.resourceTypes.length === 0))) {
    return model;
  }
  const rule: RuleModel = { effect: 'allow', origin, paths: [], resourceTypes: [], rest: {} };
  return kind === 'navigation' ? { ...model, navigation: [...model.navigation, rule] } : { ...model, resources: [...model.resources, rule] };
}

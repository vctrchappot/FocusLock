import { describe, expect, it } from 'vitest';
import { parseWorkspace, parseWorkspaceJson, type WorkspaceInput } from '../src';

function valid(): WorkspaceInput {
  return {
    schemaVersion: 1,
    id: 'history-workspace',
    name: 'Industrial Revolution',
    layout: { type: 'horizontal-split' },
    panels: [
      { id: 'research', type: 'website', title: 'Wikipedia', url: 'https://de.wikipedia.org/wiki/Industrialisierung' },
      { id: 'document', type: 'document', title: 'Document' },
    ],
    policy: {
      defaultAction: 'deny',
      network: { navigation: [{ origin: 'https://de.wikipedia.org', paths: ['/wiki/*'] }] },
    },
  };
}

describe('parseWorkspace', () => {
  it('accepts a valid workspace and fills restrictive defaults', () => {
    const result = parseWorkspace(valid());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { workspace } = result;
    expect(workspace.layout).toEqual({ type: 'horizontal-split', resizable: true, initialRatio: 0.5 });
    expect(workspace.policy.network).toMatchObject({ validateRedirects: true, popups: false, downloads: false, uploads: false });
    expect(workspace.policy.clipboard.sourceToEditor).toEqual({ mode: 'disabled' });
    expect(workspace.policy.browser).toMatchObject({ devTools: false, extensions: false, externalProtocols: false, permissions: { allow: [] } });
    expect(workspace.session.mode).toBe('focused');
  });

  it('is idempotent: parsing the parsed output yields the same value (export/import round-trip)', () => {
    const first = parseWorkspace(valid());
    if (!first.ok) throw new Error('expected valid');
    const second = parseWorkspaceJson(JSON.stringify(first.workspace));
    expect(second).toEqual(first);
  });

  it('rejects policy.defaultAction other than deny', () => {
    const input = valid() as unknown as { policy: { defaultAction: string } };
    input.policy.defaultAction = 'allow';
    expect(parseWorkspace(input).ok).toBe(false);
  });

  it('requires a policy; there is no implicit permissive default', () => {
    const { policy: _policy, ...rest } = valid();
    expect(parseWorkspace(rest).ok).toBe(false);
  });

  it.each([
    ['schemaVersion 2', (w: Record<string, unknown>) => { w.schemaVersion = 2; }],
    ['missing schemaVersion', (w: Record<string, unknown>) => { delete w.schemaVersion; }],
    ['unknown top-level key', (w: Record<string, unknown>) => { w.extra = true; }],
    ['bad id', (w: Record<string, unknown>) => { w.id = '../escape'; }],
    ['uppercase id', (w: Record<string, unknown>) => { w.id = 'History'; }],
    ['empty name', (w: Record<string, unknown>) => { w.name = ''; }],
    ['unknown layout', (w: Record<string, unknown>) => { w.layout = { type: 'grid' }; }],
    ['ratio too small', (w: Record<string, unknown>) => { w.layout = { type: 'horizontal-split', initialRatio: 0.01 }; }],
    ['no panels', (w: Record<string, unknown>) => { w.panels = []; }],
    ['three panels', (w: Record<string, unknown>) => { w.panels = [1, 2, 3]; }],
    ['single layout with two panels', (w: Record<string, unknown>) => { w.layout = { type: 'single' }; }],
    ['unsupported session mode exam', (w: Record<string, unknown>) => { w.session = { mode: 'exam' }; }],
    ['non-numeric duration', (w: Record<string, unknown>) => { w.session = { durationMinutes: 'long' }; }],
  ])('rejects %s', (_label, mutate) => {
    const input = valid() as unknown as Record<string, unknown>;
    mutate(input);
    expect(parseWorkspace(input).ok).toBe(false);
  });

  it('rejects duplicate panel ids', () => {
    const input = valid();
    (input.panels[1] as { id: string }).id = 'research';
    const result = parseWorkspace(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues.some((issue) => issue.message.includes('Duplicate'))).toBe(true);
  });

  it.each([
    ['javascript url', 'javascript:alert(1)'],
    ['file url', 'file:///etc/passwd'],
    ['data url', 'data:text/html,<script>1</script>'],
    ['not a url', 'wikipedia'],
  ])('rejects a website panel with a %s', (_label, url) => {
    const input = valid();
    (input.panels[0] as { url: string }).url = url;
    expect(parseWorkspace(input).ok).toBe(false);
  });

  it('rejects malformed patterns inside rules', () => {
    const input = valid();
    input.policy.network = { navigation: [{ origin: 'https://*.org' }] };
    expect(parseWorkspace(input).ok).toBe(false);
    input.policy.network = { navigation: [{ origin: 'https://example.com', paths: ['wiki'] }] };
    expect(parseWorkspace(input).ok).toBe(false);
  });

  it('rejects unknown keys in nested objects (typos must not silently weaken a policy)', () => {
    const input = valid() as unknown as { policy: { network: Record<string, unknown> } };
    input.policy.network.navigaton = [];
    expect(parseWorkspace(input).ok).toBe(false);
  });

  it('only accepts restrictive values for switches that Phase 1 cannot relax', () => {
    for (const key of ['popups', 'downloads', 'uploads'] as const) {
      const input = valid() as unknown as { policy: { network: Record<string, unknown> } };
      input.policy.network[key] = true;
      expect(parseWorkspace(input).ok, key).toBe(false);
    }
    const input = valid() as unknown as { policy: { clipboard?: Record<string, unknown> } };
    input.policy.clipboard = { allowExternalClipboard: true };
    expect(parseWorkspace(input).ok).toBe(false);
  });

  it('rejects permissions that cannot be enabled in Phase 1', () => {
    const input = valid() as unknown as { policy: { browser?: unknown } };
    input.policy.browser = { permissions: { allow: ['camera'] } };
    expect(parseWorkspace(input).ok).toBe(false);
  });

  it('validates clipboard transfer rules', () => {
    const base = valid() as unknown as { policy: { clipboard?: unknown } };
    base.policy.clipboard = { sourceToEditor: { mode: 'word-limit', maxWords: 1 }, sessionBudget: { words: 50 } };
    expect(parseWorkspace(base).ok).toBe(true);
    base.policy.clipboard = { sourceToEditor: { mode: 'word-limit', maxWords: 0 } };
    expect(parseWorkspace(base).ok).toBe(false);
    base.policy.clipboard = { sourceToEditor: { mode: 'word-limit' } };
    expect(parseWorkspace(base).ok).toBe(false);
    base.policy.clipboard = { sourceToEditor: { mode: 'citation-required' } };
    expect(parseWorkspace(base).ok).toBe(false);
  });

  it('reports a readable path for each issue', () => {
    const input = valid() as unknown as { panels: Array<{ url: string }> };
    input.panels[0]!.url = 'nope';
    const result = parseWorkspace(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues[0]?.path).toBe('panels.0.url');
  });
});

describe('parseWorkspaceJson', () => {
  it('returns issues instead of throwing for invalid JSON', () => {
    const result = parseWorkspaceJson('{ not json');
    expect(result.ok).toBe(false);
  });

  it.each([['null'], ['42'], ['"text"'], ['[]'], ['{}']])('rejects non-workspace JSON %s', (text) => {
    expect(parseWorkspaceJson(text).ok).toBe(false);
  });

  it('rejects oversized input before parsing', () => {
    const result = parseWorkspaceJson(`"${'a'.repeat(1_100_000)}"`);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues[0]?.message).toMatch(/too large/);
  });

  it('does not let a __proto__ key through', () => {
    const text = JSON.stringify(valid()).replace('{', '{"__proto__":{"polluted":true},');
    expect(parseWorkspaceJson(text).ok).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

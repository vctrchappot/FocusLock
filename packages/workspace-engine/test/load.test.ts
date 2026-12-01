import { describe, expect, it } from 'vitest';
import { clampRatio, lintWorkspace, loadWorkspace, ratioAfterDrag, splitExtent } from '../src';

const config = (overrides: Record<string, unknown> = {}): string =>
  JSON.stringify({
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
      network: {
        navigation: [{ origin: 'https://de.wikipedia.org', paths: ['/wiki/*'] }],
        resources: [{ origin: 'https://de.wikipedia.org' }, { origin: 'https://upload.wikimedia.org' }],
      },
      clipboard: { sourceToEditor: { mode: 'word-limit', maxWords: 1 }, sessionBudget: { words: 50 } },
    },
    ...overrides,
  });

describe('loadWorkspace', () => {
  it('loads a valid workspace with a compiled policy', () => {
    const result = loadWorkspace(config());
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.policy.navigation).toHaveLength(1);
      expect(result.warnings.length).toBeGreaterThan(0);
    }
  });

  it('fails closed on invalid JSON, empty input and wrong shapes', () => {
    for (const text of ['', '{', 'null', '[]', '{}']) {
      const result = loadWorkspace(text);
      expect(result.ok, text).toBe(false);
      if (!result.ok) expect(result.issues.length).toBeGreaterThan(0);
    }
  });

  it('rejects a panel whose start URL is not navigable under the policy', () => {
    const result = loadWorkspace(
      config({
        panels: [
          { id: 'research', type: 'website', title: 'Other', url: 'https://example.com/' },
          { id: 'document', type: 'document', title: 'Document' },
        ],
      }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues[0]).toMatchObject({ path: 'panels.0.url' });
  });

  it('rejects a start URL that is only allowed as a resource', () => {
    const result = loadWorkspace(
      config({
        panels: [
          { id: 'research', type: 'website', title: 'Images', url: 'https://upload.wikimedia.org/x.png' },
          { id: 'document', type: 'document', title: 'Document' },
        ],
      }),
    );
    expect(result.ok).toBe(false);
  });
});

describe('lintWorkspace', () => {
  const warnings = (overrides: Record<string, unknown>) => {
    const result = loadWorkspace(config(overrides));
    if (!result.ok) throw new Error(JSON.stringify(result.issues));
    return result.warnings.map((warning) => warning.code);
  };

  it('always notes that OS clipboard and other devices are out of reach', () => {
    expect(warnings({})).toContain('os-clipboard-not-enforceable');
  });

  it('flags plain HTTP origins and wildcards', () => {
    const codes = warnings({
      policy: {
        defaultAction: 'deny',
        network: { navigation: [{ origin: 'http://de.wikipedia.org' }, { origin: 'https://*.wikipedia.org' }] },
      },
      panels: [
        { id: 'research', type: 'website', title: 'W', url: 'http://de.wikipedia.org/' },
        { id: 'document', type: 'document', title: 'D' },
      ],
    });
    expect(codes).toContain('insecure-http-origin');
    expect(codes).toContain('wildcard-origin');
  });

  it('flags missing budgets for limited clipboards, devtools, frames and websockets', () => {
    const codes = warnings({
      policy: {
        defaultAction: 'deny',
        network: {
          navigation: [{ origin: 'https://de.wikipedia.org' }],
          resources: [{ origin: 'https://x.test', resourceTypes: ['webSocket', 'subFrame'] }],
        },
        clipboard: { sourceToEditor: { mode: 'word-limit', maxWords: 1 } },
        browser: { devTools: true },
      },
    });
    expect(codes).toEqual(expect.arrayContaining(['no-session-budget', 'devtools-enabled', 'websocket-allowed', 'subframe-allowed']));
  });

  it('does not warn about a missing budget when one is configured', () => {
    expect(warnings({})).not.toContain('no-session-budget');
  });

  it('exposes lintWorkspace directly', () => {
    const result = loadWorkspace(config());
    if (!result.ok) throw new Error('expected valid');
    expect(lintWorkspace(result.workspace)).toEqual(result.warnings);
  });
});

describe('layout math', () => {
  it('clamps ratios and tolerates non-finite input', () => {
    expect(clampRatio(0)).toBe(0.15);
    expect(clampRatio(1)).toBe(0.85);
    expect(clampRatio(0.4)).toBe(0.4);
    expect(clampRatio(Number.NaN)).toBe(0.5);
    expect(clampRatio(Number.POSITIVE_INFINITY)).toBe(0.5);
  });

  it('splits integer extents without losing a pixel', () => {
    for (const total of [0, 1, 301, 1000, 1279]) {
      for (const ratio of [0.15, 0.333, 0.5, 0.85]) {
        const { first, second } = splitExtent(total, ratio, 8);
        expect(first + second + (total > 8 ? 8 : total)).toBeGreaterThanOrEqual(Math.min(total, 8));
        expect(first).toBeGreaterThanOrEqual(0);
        expect(second).toBeGreaterThanOrEqual(0);
        if (total > 8) expect(first + second).toBe(total - 8);
      }
    }
  });

  it('applies drag deltas and clamps at the limits', () => {
    expect(ratioAfterDrag(0.5, 100, 1008, 8)).toBeCloseTo(0.6, 5);
    expect(ratioAfterDrag(0.5, 10_000, 1008, 8)).toBe(0.85);
    expect(ratioAfterDrag(0.5, -10_000, 1008, 8)).toBe(0.15);
  });
});

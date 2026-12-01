import { describe, expect, it } from 'vitest';
import { loadWorkspace } from '@focuslock/workspace-engine';
import { configToModel, emptyModel, modelToConfig, originOf, withLayoutType, withPanelOriginsAllowed, withPanelType } from '../src/lib/builder/model';
import { BUILT_IN_TEMPLATES } from '../src/lib/builder/templates';
import { issueText } from '../src/lib/builder/messages';
import { validateConfig } from '../src/lib/builder/validate';

const ID = '3f1c0f6e-6f2e-4c53-9d0a-0a4b1f4d2b11';

describe('built-in templates', () => {
  for (const template of BUILT_IN_TEMPLATES) {
    it(`"${template.name}" loads as a valid workspace`, () => {
      const result = loadWorkspace(JSON.stringify(modelToConfig(template.build(), ID)));
      expect(result.ok ? [] : result.issues).toEqual([]);
    });
  }

  it('have unique keys', () => {
    expect(new Set(BUILT_IN_TEMPLATES.map((t) => t.key)).size).toBe(BUILT_IN_TEMPLATES.length);
  });
});

describe('model <-> config', () => {
  it('round-trips every template without loss', () => {
    for (const template of BUILT_IN_TEMPLATES) {
      const model = template.build();
      expect(configToModel(modelToConfig(model, ID))).toEqual(model);
    }
  });

  it('keeps rule fields the form does not expose', () => {
    const research = BUILT_IN_TEMPLATES.find((t) => t.key === 'wikipedia-research');
    if (!research) throw new Error('template missing');
    const config = modelToConfig(research.build(), ID) as { policy: { network: { navigation: Array<Record<string, unknown>> } } };
    config.policy.network.navigation[0] = { ...config.policy.network.navigation[0], id: 'my-rule', query: { q: '*' }, methods: ['GET'] };
    const again = modelToConfig(configToModel(config), ID) as typeof config;
    expect(again.policy.network.navigation[0]).toMatchObject({ id: 'my-rule', query: { q: '*' }, methods: ['GET'] });
  });

  it('survives unusable stored drafts', () => {
    for (const bad of [null, undefined, 42, 'x', [], { panels: 'nope' }, { policy: { network: { navigation: [1, null, 'x'] } } }]) {
      expect(() => configToModel(bad)).not.toThrow();
    }
    expect(configToModel(null)).toEqual(emptyModel());
  });

  it('writes the id it is given and drops empty optional values', () => {
    const config = modelToConfig(emptyModel(), ID);
    expect(config.id).toBe(ID);
    expect(config).not.toHaveProperty('description');
    expect(validateConfig(config).ok).toBe(true);
  });
});

describe('structural edits', () => {
  it('adds and removes the second panel with the layout', () => {
    const split = withLayoutType(emptyModel(), 'horizontal-split');
    expect(split.panels.map((p) => p.type)).toEqual(['document', 'website']);
    expect(new Set(split.panels.map((p) => p.id)).size).toBe(2);
    const single = withLayoutType(split, 'single');
    expect(single.panels).toHaveLength(1);
    expect(single.layout.type).toBe('single');
  });

  it('keeps panel ids unique when switching types', () => {
    const split = withLayoutType(emptyModel(), 'horizontal-split');
    const swapped = withPanelType(split, 1, 'document');
    expect(new Set(swapped.panels.map((p) => p.id)).size).toBe(2);
  });

  it('allows the origins of website panels exactly once', () => {
    const model = withLayoutType(emptyModel(), 'horizontal-split');
    const website = model.panels.find((p) => p.type === 'website');
    if (!website) throw new Error('no website panel');
    website.url = 'https://de.wikipedia.org/wiki/Industrialisierung';
    const allowed = withPanelOriginsAllowed(model);
    expect(allowed.navigation.map((r) => r.origin)).toEqual(['https://de.wikipedia.org']);
    expect(allowed.resources.map((r) => r.origin)).toEqual(['https://de.wikipedia.org']);
    expect(withPanelOriginsAllowed(allowed)).toBe(allowed);
    expect(validateConfig(modelToConfig(allowed, ID)).ok).toBe(true);
  });

  it('extracts origins only from http(s) URLs', () => {
    expect(originOf('https://a.example/x?y#z')).toBe('https://a.example');
    expect(originOf('http://a.example:8080/x')).toBe('http://a.example:8080');
    for (const bad of ['', 'javascript:alert(1)', 'file:///etc/passwd', 'not a url']) expect(originOf(bad)).toBeNull();
  });
});

describe('validation feedback', () => {
  it('reports a website panel that no rule allows, in German', () => {
    const model = withLayoutType(emptyModel(), 'horizontal-split');
    const index = model.panels.findIndex((p) => p.type === 'website');
    const website = model.panels[index];
    if (!website) throw new Error('no website panel');
    website.url = 'https://example.org/';
    const result = validateConfig(modelToConfig(model, ID));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.map(issueText).join('\n')).toContain(`Panel ${index + 1}: Adresse: Die Start-Adresse ist durch keine Navigationsregel freigegeben`);
    }
  });

  it('rejects settings the client cannot enforce', () => {
    const config = modelToConfig(emptyModel(), ID) as { policy: { clipboard: Record<string, unknown> } };
    config.policy.clipboard.allowExternalClipboard = true;
    expect(validateConfig(config).ok).toBe(false);
  });
});

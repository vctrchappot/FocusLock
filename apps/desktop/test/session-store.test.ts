import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SessionStore } from '../src/main/storage/session-store';

let base: string;
beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'focuslock-store-'));
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

describe('SessionStore', () => {
  it('creates a session with the injected start time and persists it', () => {
    const store = new SessionStore(base, 'ws', () => 1234);
    expect(store.loadSession()).toEqual({ startedAt: 1234, ledger: { wordsTransferred: 0 } });
    expect(new SessionStore(base, 'ws', () => 9999).loadSession().startedAt).toBe(1234);
  });

  it('persists only counters for the clipboard, never text', () => {
    const store = new SessionStore(base, 'ws');
    store.saveSession({ startedAt: 1, ledger: { wordsTransferred: 7 } });
    const raw = readFileSync(join(base, 'ws', 'session.json'), 'utf8');
    expect(JSON.parse(raw)).toEqual({ startedAt: 1, ledger: { wordsTransferred: 7 } });
  });

  it('starts a fresh session when the record is corrupt or implausible', () => {
    const store = new SessionStore(base, 'ws', () => 55);
    for (const bad of ['{', '[]', '{"startedAt":"x"}', '{"startedAt":1,"ledger":{"wordsTransferred":-3}}', '{"startedAt":1,"ledger":{"wordsTransferred":1.5}}']) {
      writeFileSync(join(base, 'ws', 'session.json'), bad);
      expect(store.loadSession()).toEqual({ startedAt: 55, ledger: { wordsTransferred: 0 } });
    }
  });

  it('saves and loads documents atomically (no temp files left behind)', () => {
    const store = new SessionStore(base, 'ws');
    expect(store.loadDocument('document')).toBeNull();
    store.saveDocument('document', { type: 'doc', content: [{ type: 'paragraph' }] });
    expect(store.loadDocument('document')).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] });
    expect(readdirSync(join(base, 'ws')).filter((name) => name.endsWith('.tmp'))).toEqual([]);
  });

  it('ignores a stored document that is not a doc', () => {
    const store = new SessionStore(base, 'ws');
    writeFileSync(join(base, 'ws', 'document-document.json'), '{"type":"html"}');
    expect(store.loadDocument('document')).toBeNull();
    writeFileSync(join(base, 'ws', 'document-document.json'), 'not json');
    expect(store.loadDocument('document')).toBeNull();
  });

  it('rejects oversize documents', () => {
    const store = new SessionStore(base, 'ws');
    expect(() => store.saveDocument('document', { type: 'doc', blob: 'x'.repeat(5_000_001) })).toThrow(/too large/);
  });

  it.each(['../evil', 'a/b', '', 'UPPER', '.', '..'])('rejects workspace id %j', (id) => {
    expect(() => new SessionStore(base, id)).toThrow();
  });

  it.each(['../evil', 'a/b', '', 'UPPER'])('rejects panel id %j', (id) => {
    const store = new SessionStore(base, 'ws');
    expect(() => store.loadDocument(id)).toThrow();
    expect(() => store.saveDocument(id, { type: 'doc' })).toThrow();
  });

  it('reset wipes documents and session', () => {
    const store = new SessionStore(base, 'ws', () => 1);
    store.saveDocument('document', { type: 'doc' });
    store.saveSession({ startedAt: 1, ledger: { wordsTransferred: 9 } });
    store.reset();
    expect(store.loadDocument('document')).toBeNull();
    expect(store.loadSession().ledger.wordsTransferred).toBe(0);
  });

  it('loads research per session and ignores malformed saved sources', () => {
    const store = new SessionStore(base, 'session');
    const empty = { note: '', sources: [] };
    expect(store.loadResearch()).toEqual(empty);
    store.saveResearch({ note: 'Beobachtung', sources: [] });
    expect(new SessionStore(base, 'session').loadResearch()).toEqual({ note: 'Beobachtung', sources: [] });
    expect(new SessionStore(base, 'other').loadResearch()).toEqual(empty);
    writeFileSync(join(base, 'session', 'research.json'), '{"note":"x","sources":[{"url":"javascript:alert(1)"}]}');
    expect(store.loadResearch()).toEqual(empty);
    store.saveResearch({ note: 'Neue Beobachtung', sources: [] });
    store.reset();
    expect(store.loadResearch()).toEqual(empty);
  });

  it('keeps workspaces separate', () => {
    new SessionStore(base, 'one').saveDocument('document', { type: 'doc', n: 1 });
    expect(new SessionStore(base, 'two').loadDocument('document')).toBeNull();
  });
});

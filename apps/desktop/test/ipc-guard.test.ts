import { describe, expect, it } from 'vitest';
import { authorizeSender, originOf, type SenderRegistry } from '../src/main/ipc-guard';

const registry = (overrides: Partial<SenderRegistry> = {}): SenderRegistry => ({
  shellWebContentsId: 1,
  shellOrigin: 'focuslock-app://shell',
  sites: new Map([[7, 'research']]),
  ...overrides,
});
const shellFrame = { webContentsId: 1, isTopFrame: true, frameUrl: 'focuslock-app://shell/index.html' };

describe('originOf', () => {
  it('builds scheme://host for custom and standard schemes', () => {
    expect(originOf('focuslock-app://shell/index.html')).toBe('focuslock-app://shell');
    expect(originOf('http://127.0.0.1:5173/x')).toBe('http://127.0.0.1:5173');
  });
  it('returns null for unparsable or host-less URLs', () => {
    expect(originOf('')).toBeNull();
    expect(originOf('not a url')).toBeNull();
    expect(originOf('about:blank')).toBeNull();
  });
});

describe('authorizeSender: shell channels', () => {
  it('accepts the registered shell showing our bundle', () => {
    expect(authorizeSender(shellFrame, registry(), 'shell')).toEqual({ ok: true, role: 'shell' });
  });

  it('rejects other webContents ids, including website views', () => {
    expect(authorizeSender({ ...shellFrame, webContentsId: 7 }, registry(), 'shell').ok).toBe(false);
    expect(authorizeSender({ ...shellFrame, webContentsId: 999 }, registry(), 'shell').ok).toBe(false);
  });

  it('rejects subframes of the shell', () => {
    expect(authorizeSender({ ...shellFrame, isTopFrame: false }, registry(), 'shell').ok).toBe(false);
  });

  it('rejects the shell webContents after it navigated to a foreign origin', () => {
    for (const frameUrl of ['https://evil.test/', 'focuslock-app://other/index.html', 'file:///etc/passwd', 'http://shell/', '', 'garbage']) {
      expect(authorizeSender({ ...shellFrame, frameUrl }, registry(), 'shell').ok, frameUrl).toBe(false);
    }
  });

  it('rejects everything while no shell is registered yet', () => {
    expect(authorizeSender(shellFrame, registry({ shellWebContentsId: null }), 'shell').ok).toBe(false);
  });

  it('does not accept an origin that merely starts with the shell origin', () => {
    expect(authorizeSender({ ...shellFrame, frameUrl: 'focuslock-app://shell.evil.test/' }, registry(), 'shell').ok).toBe(false);
  });
});

describe('authorizeSender: site channels', () => {
  const site = { webContentsId: 7, isTopFrame: true, frameUrl: 'https://de.wikipedia.org/wiki/X' };

  it('accepts a registered website view and reports its panel', () => {
    expect(authorizeSender(site, registry(), 'site')).toEqual({ ok: true, role: 'site', panelId: 'research' });
  });

  it('rejects unregistered contents and embedded frames', () => {
    expect(authorizeSender({ ...site, webContentsId: 8 }, registry(), 'site').ok).toBe(false);
    expect(authorizeSender({ ...site, isTopFrame: false }, registry(), 'site').ok).toBe(false);
  });

  it('does not let the shell act as a site or a site act as the shell', () => {
    expect(authorizeSender(shellFrame, registry(), 'site').ok).toBe(false);
    expect(authorizeSender(site, registry(), 'shell').ok).toBe(false);
  });
});

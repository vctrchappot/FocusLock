import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findUnsafeLaunchSwitch, parseLaunchOptions } from '../src/main/args';
import { resolveAssetPath } from '../src/main/asset-path';
import { loadWorkspaceFile } from '../src/main/config';
import { NoticeBus } from '../src/main/notices';
import { isShellRequestAllowed } from '../src/main/shell-guard';
import type { Notice } from '../src/shared/ipc';

describe('parseLaunchOptions', () => {
  it('reads --workspace and --reset-session and ignores unknown flags', () => {
    expect(parseLaunchOptions(['--inspect=0', '--workspace=/tmp/a.json', '--reset-session'])).toEqual({ workspacePath: '/tmp/a.json', resetSession: true });
    expect(parseLaunchOptions([])).toEqual({ workspacePath: undefined, resetSession: false });
    expect(parseLaunchOptions(['--workspace='])).toEqual({ workspacePath: undefined, resetSession: false });
  });
  it('the last --workspace wins', () => {
    expect(parseLaunchOptions(['--workspace=/a', '--workspace=/b']).workspacePath).toBe('/b');
  });
});

describe('findUnsafeLaunchSwitch', () => {
  it.each(['no-sandbox', 'disable-web-security', 'ignore-certificate-errors', 'proxy-server', 'host-resolver-rules'])(
    'rejects the %s switch',
    (flag) => expect(findUnsafeLaunchSwitch({ hasSwitch: (name) => name === flag })).toBe(flag),
  );

  it('accepts a launch with only a profile path', () => {
    const switches = new Set(['user-data-dir']);
    expect(findUnsafeLaunchSwitch({ hasSwitch: (name) => switches.has(name) })).toBeUndefined();
  });
});

describe('isShellRequestAllowed', () => {
  it('allows only the shell bundle and data URLs', () => {
    expect(isShellRequestAllowed('focuslock-app://shell/assets/index.js', undefined)).toBe(true);
    expect(isShellRequestAllowed('data:font/woff2;base64,AAAA', undefined)).toBe(true);
  });
  it.each([
    'https://example.com/', 'http://127.0.0.1:5173/', 'file:///etc/passwd', 'focuslock-app://other/x', 'ws://127.0.0.1:5173/', 'blob:null/1', 'garbage', '',
  ])('blocks %j', (url) => {
    expect(isShellRequestAllowed(url, undefined)).toBe(false);
  });
  it('allows the dev server (and its HMR socket) only when configured', () => {
    expect(isShellRequestAllowed('http://localhost:5173/src/main.tsx', 'http://localhost:5173')).toBe(true);
    expect(isShellRequestAllowed('ws://localhost:5173/', 'http://localhost:5173')).toBe(true);
    expect(isShellRequestAllowed('http://localhost:5174/', 'http://localhost:5173')).toBe(false);
    expect(isShellRequestAllowed('https://example.com/', 'http://localhost:5173')).toBe(false);
  });
});

describe('resolveAssetPath', () => {
  const root = resolve('/srv/renderer');
  it('maps paths below the root and defaults to index.html', () => {
    expect(resolveAssetPath(root, '/assets/app.js')).toBe(join(root, 'assets/app.js'));
    expect(resolveAssetPath(root, '/')).toBe(join(root, 'index.html'));
  });
  it.each(['/../secret', '/%2e%2e/secret', '/assets/../../secret', '/..%2fsecret', '/a\\..\\b', '/a%00b', '/%E0%A4%A'])('rejects %s', (path) => {
    expect(resolveAssetPath(root, path)).toBeNull();
  });
});

describe('loadWorkspaceFile', () => {
  const withFile = (content: string, fn: (path: string) => void): void => {
    const dir = mkdtempSync(join(tmpdir(), 'focuslock-cfg-'));
    try {
      const path = join(dir, 'w.json');
      writeFileSync(path, content);
      fn(path);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it('fails for missing files, directories and invalid content', () => {
    expect(loadWorkspaceFile('/nonexistent/x.json')).toMatchObject({ ok: false });
    expect(loadWorkspaceFile(tmpdir())).toMatchObject({ ok: false });
    withFile('{', (path) => expect(loadWorkspaceFile(path).ok).toBe(false));
  });

  it('loads the bundled sample workspace and hashes the file as loaded', () => {
    const sample = resolve(__dirname, '../resources/workspaces/industrialisierung.json');
    const result = loadWorkspaceFile(sample);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('NoticeBus', () => {
  it('numbers notices and throttles repeated blocked subresources', () => {
    const sent: Notice[] = [];
    let now = 1000;
    const bus = new NoticeBus((n) => sent.push(n), () => now);
    const blocked = { kind: 'resource-blocked', panelId: 'p', host: 'a.test', reason: 'no-matching-rule' } as const;
    bus.emit(blocked);
    bus.emit(blocked);
    now += 1500;
    bus.emit(blocked);
    bus.emit({ ...blocked, host: 'b.test' });
    expect(sent.map((n) => n.id)).toEqual([1, 2, 3]);
  });

  it('never throttles navigation blocks or clipboard outcomes', () => {
    const sent: Notice[] = [];
    const bus = new NoticeBus((n) => sent.push(n), () => 1);
    for (let i = 0; i < 3; i += 1) bus.emit({ kind: 'navigation-blocked', panelId: 'p', host: 'a.test', reason: 'no-matching-rule' });
    expect(sent).toHaveLength(3);
  });
});

import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';
import type { Fixture } from './servers';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '../../../apps/desktop');

export interface Launched {
  app: ElectronApplication;
  page: Page;
  userData: string;
  close(): Promise<void>;
}

export function workspaceFor(fx: Fixture, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 1,
    id: 'e2e-workspace',
    name: 'E2E Auftrag',
    layout: { type: 'horizontal-split' },
    panels: [
      { id: 'research', type: 'website', title: 'Quelle', url: `${fx.main}/wiki/Alpha` },
      { id: 'document', type: 'document', title: 'Dokument' },
    ],
    policy: {
      defaultAction: 'deny',
      network: {
        navigation: [{ id: 'nav', origin: fx.main, paths: ['/wiki/*'] }],
        resources: [{ origin: fx.main }, { origin: fx.media }],
      },
      clipboard: {
        sourceToEditor: { mode: 'word-limit', maxWords: 1 },
        editorToEditor: { mode: 'unrestricted' },
        sessionBudget: { words: 3 },
      },
    },
    session: { mode: 'focused', durationMinutes: 45 },
    ...overrides,
  };
}

/** Hosts that are themselves Electron apps export ELECTRON_RUN_AS_NODE, which makes the binary behave as plain Node. */
function cleanEnv(userData: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value;
  }
  env.FOCUSLOCK_USER_DATA = userData;
  return env;
}

/** Website views are Pages too for Playwright; the shell is the one served from our own scheme. */
async function shellPage(app: ElectronApplication): Promise<Page> {
  for (let i = 0; i < 100; i += 1) {
    const found = app.windows().find((p) => p.url().startsWith('focuslock-app://'));
    if (found) return found;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('shell page did not appear');
}

export async function launch(config: object | string, opts: { userData?: string; args?: string[]; env?: Record<string, string> } = {}): Promise<Launched> {
  const dir = mkdtempSync(join(tmpdir(), 'focuslock-e2e-'));
  const configPath = join(dir, 'workspace.json');
  writeFileSync(configPath, typeof config === 'string' ? config : JSON.stringify(config));
  const userData = opts.userData ?? join(dir, 'userdata');
  const app = await electron.launch({
    executablePath: electronPath as unknown as string,
    args: [appDir, `--workspace=${configPath}`, ...(opts.args ?? [])],
    env: { ...cleanEnv(userData), ...opts.env },
  });
  await app.firstWindow();
  const page = await shellPage(app);
  return {
    app,
    page,
    userData,
    close: async () => {
      await app.close().catch(() => undefined);
      if (!opts.userData) rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** Runs code in the main world of the website view whose URL starts with `prefix`. */
export async function inSite<T>(app: ElectronApplication, prefix: string, code: string): Promise<T> {
  return app.evaluate(
    ({ webContents }, { prefix, code }) => {
      const wc = webContents.getAllWebContents().find((c) => c.getURL().startsWith(prefix));
      if (!wc) throw new Error(`no site view at ${prefix}`);
      return wc.executeJavaScript(code, true);
    },
    { prefix, code },
  ) as Promise<T>;
}

/** URL of the (first) site view, or null. Site views are every webContents that is not the shell. */
export async function siteUrls(app: ElectronApplication): Promise<string[]> {
  return app.evaluate(({ webContents }) =>
    webContents.getAllWebContents().map((c) => c.getURL()).filter((u) => u.startsWith('http')),
  );
}

export async function waitForSiteUrl(app: ElectronApplication, expected: string, timeout = 8000): Promise<void> {
  const start = Date.now();
  for (;;) {
    if ((await siteUrls(app)).includes(expected)) return;
    if (Date.now() - start > timeout) throw new Error(`site never reached ${expected}; got ${JSON.stringify(await siteUrls(app))}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** Gives pending navigations a moment to (not) happen. */
export const settle = (ms = 700): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** The shell's native edit commands, i.e. what Cmd/Ctrl+C/X/V and the Edit menu invoke on the focused contents. */
export async function shellCommand(app: ElectronApplication, command: 'copy' | 'cut' | 'paste'): Promise<void> {
  await app.evaluate(({ webContents }, command) => {
    const shell = webContents.getAllWebContents().find((c) => c.getURL().startsWith('focuslock-app://'));
    if (!shell) throw new Error('no shell');
    shell.focus();
    shell[command]();
  }, command);
}

/** Writes plain text to the OS clipboard and verifies it arrived, so "external content is ignored" tests can never pass vacuously. */
export async function writeOsClipboard(app: ElectronApplication, text: string): Promise<void> {
  const written = await app.evaluate(({ clipboard }, text) => {
    clipboard.writeText(text);
    return clipboard.readText();
  }, text);
  if (written !== text) throw new Error(`OS clipboard write did not take effect (got ${JSON.stringify(written)})`);
}

/**
 * Puts rich content (text/html + text/plain) on the OS clipboard through a real copy of an element
 * outside the editor, like another application would. Electron 45's main-process clipboard has no HTML API.
 */
export async function writeRichOsClipboard(app: ElectronApplication, page: Page, html: string, plain: string): Promise<void> {
  await page.evaluate((html) => {
    const holder = document.createElement('div');
    holder.innerHTML = html;
    holder.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.append(holder);
    const range = document.createRange();
    range.selectNodeContents(holder);
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    // Deprecated, but the only way to trigger a real copy (text/html + text/plain) from page code.
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    document.execCommand('copy');
    selection?.removeAllRanges();
    holder.remove();
  }, html);
  const written = await readOsClipboard(app);
  if (written !== plain) throw new Error(`rich OS clipboard write did not take effect (got ${JSON.stringify(written)})`);
}

export async function readOsClipboard(app: ElectronApplication): Promise<string> {
  return app.evaluate(({ clipboard }) => clipboard.readText());
}

/** Selects the contents of an element in the site view and issues the native "copy" command (what Cmd/Ctrl+C and the Edit menu do). */
export async function copyFromSite(app: ElectronApplication, prefix: string, elementId: string, command: 'copy' | 'cut' = 'copy'): Promise<void> {
  await inSite(app, prefix, `(() => { const r = document.createRange(); r.selectNodeContents(document.getElementById('${elementId}')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); })()`);
  await app.evaluate(({ webContents }, { prefix, command }) => {
    const wc = webContents.getAllWebContents().find((c) => c.getURL().startsWith(prefix));
    if (!wc) throw new Error('no site');
    wc.focus();
    if (command === 'copy') wc.copy(); else wc.cut();
  }, { prefix, command });
}

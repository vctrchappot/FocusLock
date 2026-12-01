import { expect, test } from '@playwright/test';
import { inSite, launch, settle, siteUrls, waitForSiteUrl, workspaceFor, type Launched } from './fixtures/app';
import { startFixture, type Fixture } from './fixtures/servers';

let fx: Fixture;
let run: Launched;

test.beforeEach(async () => {
  fx = await startFixture();
  run = await launch(workspaceFor(fx), { args: ['--use-fake-device-for-media-stream'] });
  await expect(run.page.getByTestId('shell-ready')).toBeVisible();
  await waitForSiteUrl(run.app, `${fx.main}/wiki/Alpha`);
});
test.afterEach(async () => {
  await run.close();
  await fx.close();
});

const windowCount = (): Promise<number> => run.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
const webContentsCount = (): Promise<number> => run.app.evaluate(({ webContents }) => webContents.getAllWebContents().length);

test.describe('pop-ups and new windows', () => {
  test('window.open is denied and no window or view is created', async () => {
    const before = await webContentsCount();
    const result = await inSite<string>(run.app, fx.main, `String(window.open('${fx.main}/wiki/Beta', '_blank'))`);
    await settle();
    expect(result).toBe('null');
    expect(await windowCount()).toBe(1);
    expect(await webContentsCount()).toBe(before);
    await expect(run.page.getByTestId('status-message')).toContainText('Neue Fenster');
  });

  test('target=_blank links do not open anything', async () => {
    const before = await webContentsCount();
    await inSite(run.app, fx.main, `document.getElementById('blank').click()`);
    await settle();
    expect(await windowCount()).toBe(1);
    expect(await webContentsCount()).toBe(before);
    expect(await siteUrls(run.app)).toEqual([`${fx.main}/wiki/Alpha`]);
  });
});

test.describe('downloads', () => {
  test('attachment responses are not downloaded', async () => {
    await inSite(run.app, fx.main, `document.getElementById('download').click()`);
    await expect(run.page.getByTestId('status-message')).toContainText('Downloads');
  });

  test('download attribute links are not downloaded', async () => {
    await inSite(run.app, fx.main, `document.getElementById('download-attr').click()`);
    await expect(run.page.getByTestId('status-message')).toContainText('Downloads');
  });
});

test.describe('permissions', () => {
  test('geolocation, notifications, camera/microphone and clipboard-read are denied', async () => {
    const geo = await inSite<number>(
      run.app,
      fx.main,
      `new Promise((resolve) => navigator.geolocation.getCurrentPosition(() => resolve(0), (e) => resolve(e.code)))`,
    );
    expect(geo).toBe(1); // PERMISSION_DENIED

    expect(await inSite<string>(run.app, fx.main, `Notification.requestPermission()`)).toBe('denied');

    // Virtual media devices make this assertion independent of CI camera hardware.
    // Audio-only requests may stay pending on some
    // platforms before reaching the handler (documented in docs/security/limitations.md); the
    // invariant that matters is that access is never granted.
    const camera = await inSite<string>(run.app, fx.main, `navigator.mediaDevices.getUserMedia({ video: true }).then(() => 'granted', (e) => e.name)`);
    expect(camera).toBe('NotAllowedError');
    const microphone = await inSite<string>(
      run.app,
      fx.main,
      `Promise.race([navigator.mediaDevices.getUserMedia({ audio: true }).then(() => 'granted', (e) => e.name), new Promise((r) => setTimeout(() => r('pending'), 2500))])`,
    );
    expect(microphone).not.toBe('granted');

    const clip = await inSite<string>(run.app, fx.main, `navigator.clipboard.readText().then(() => 'granted', (e) => e.name)`);
    expect(clip).not.toBe('granted');

    const write = await inSite<string>(run.app, fx.main, `navigator.clipboard.writeText('x').then(() => 'granted', (e) => e.name)`);
    expect(write).not.toBe('granted');

    const display = await inSite<string>(run.app, fx.main, `navigator.mediaDevices.getDisplayMedia({ video: true }).then(() => 'granted', (e) => e.name)`);
    expect(display).not.toBe('granted');
  });
});

test.describe('privileged APIs', () => {
  test('website content has no access to Node, Electron or the shell API', async () => {
    const probe = await inSite<Record<string, string>>(
      run.app,
      fx.main,
      `({
        require: typeof require, process: typeof process, module: typeof module, Buffer: typeof Buffer,
        electron: typeof electron, ipcRenderer: typeof ipcRenderer, focuslock: typeof focuslock,
        windowFocuslock: typeof window.focuslock, nodeVersion: String(window.process?.versions?.node),
      })`,
    );
    expect(Object.values(probe).every((type) => type === 'undefined'), JSON.stringify(probe)).toBe(true);
  });

  test('the shell exposes exactly the declared API and no Node primitives', async () => {
    const info = await run.page.evaluate(() => {
      const scope = window as unknown as Record<string, unknown>;
      return {
        keys: Object.keys(scope.focuslock as object).sort(),
        require: typeof scope.require,
        process: typeof scope.process,
        ipc: typeof scope.ipcRenderer,
      };
    });
    expect(info.keys).toEqual(
      ['copyFromEditor', 'getHints', 'getState', 'joinSession', 'loadDocument', 'loadResearch', 'navigateSite', 'onClipboardState', 'onNotice', 'onSiteState', 'openResearchSource', 'pasteIntoEditor', 'saveDocument', 'setLayout', 'submitDocument', 'updateResearch'],
    );
    expect(info).toMatchObject({ require: 'undefined', process: 'undefined', ipc: 'undefined' });
  });

  test('the shell cannot be navigated away or reach the network', async () => {
    const outcome = await run.page.evaluate(async () => {
      const fetched = await fetch('https://example.com/', { mode: 'no-cors' }).then(() => 'ok', () => 'blocked');
      return fetched;
    });
    expect(outcome).toBe('blocked');
    await run.page.evaluate(() => { location.href = 'https://example.com/'; });
    await settle(500);
    expect(run.page.url()).toMatch(/^focuslock-app:\/\/shell\//);
  });
});

test.describe('hardening', () => {
  test('developer tools cannot be opened for the shell or the site', async () => {
    const opened = await run.app.evaluate(({ webContents }) => {
      for (const wc of webContents.getAllWebContents()) wc.openDevTools();
      return webContents.getAllWebContents().some((wc) => wc.isDevToolsOpened());
    });
    expect(opened).toBe(false);
  });

  test('no browser extensions are loaded', async () => {
    const count = await run.app.evaluate(({ webContents }) =>
      webContents.getAllWebContents().reduce((n, wc) => n + wc.session.extensions.getAllExtensions().length, 0),
    );
    expect(count).toBe(0);
  });

  test('website views use sandbox, context isolation and no node integration', async () => {
    const prefs = await run.app.evaluate(({ webContents }) =>
      webContents
        .getAllWebContents()
        .filter((wc) => wc.getURL().startsWith('http'))
        .map((wc) => {
          const p = (wc as unknown as { getLastWebPreferences(): Record<string, unknown> }).getLastWebPreferences();
          return { sandbox: p.sandbox, contextIsolation: p.contextIsolation, nodeIntegration: p.nodeIntegration, webSecurity: p.webSecurity, webviewTag: p.webviewTag };
        }),
    );
    expect(prefs).toEqual([{ sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, webviewTag: false }]);
  });

  test('the shell session is separate from every website session', async () => {
    const separate = await run.app.evaluate(({ webContents }) => {
      const all = webContents.getAllWebContents();
      const shell = all.find((c) => c.getURL().startsWith('focuslock-app://'));
      return all.filter((c) => c !== shell).every((c) => c.session !== shell?.session);
    });
    expect(separate).toBe(true);
  });
});

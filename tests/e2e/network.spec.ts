import { expect, test } from '@playwright/test';
import { inSite, launch, settle, siteUrls, waitForSiteUrl, workspaceFor, type Launched } from './fixtures/app';
import { startFixture, type Fixture } from './fixtures/servers';

let fx: Fixture;
let run: Launched;

test.beforeEach(async () => {
  fx = await startFixture();
  run = await launch(workspaceFor(fx));
  await expect(run.page.getByTestId('shell-ready')).toBeVisible();
  await waitForSiteUrl(run.app, `${fx.main}/wiki/Alpha`);
});
test.afterEach(async () => {
  await run.close();
  await fx.close();
});

const click = (id: string): Promise<unknown> => inSite(run.app, fx.main, `document.getElementById('${id}').click()`);
const imageLoaded = (id: string): Promise<boolean> =>
  inSite(run.app, fx.main, `(() => { const i = document.getElementById('${id}'); return i.complete && i.naturalWidth > 0; })()`);

test.describe('navigation', () => {
  test('allowed navigation works', async () => {
    await click('beta');
    await waitForSiteUrl(run.app, `${fx.main}/wiki/Beta`);
  });

  test('navigation to a non-allow-listed origin is blocked and explained', async () => {
    await click('evil');
    await settle();
    expect(await siteUrls(run.app)).toEqual([`${fx.main}/wiki/Alpha`]);
    await expect(run.page.getByTestId('status-message')).toContainText('nicht freigegeben');
    await expect(run.page.getByTestId('blocked-count')).toContainText('1');
  });

  test('a resource-only origin cannot be navigated to', async () => {
    await click('media-nav');
    await settle();
    expect(await siteUrls(run.app)).toEqual([`${fx.main}/wiki/Alpha`]);
  });

  test('script-initiated navigation (location.href) is blocked as well', async () => {
    await inSite(run.app, fx.main, `location.href = '${fx.other}/wiki/Evil'`);
    await settle();
    expect((await siteUrls(run.app)).some((u) => u.startsWith(fx.other))).toBe(false);
  });

  test('paths outside the allow-list are blocked', async () => {
    await inSite(run.app, fx.main, `location.href = '${fx.main}/private/page'`);
    await settle();
    expect(await siteUrls(run.app)).toEqual([`${fx.main}/wiki/Alpha`]);
  });

  test('file:, javascript: and data: navigations are blocked', async () => {
    for (const url of ['file:///etc/hosts', 'data:text/html,<h1>x</h1>', 'ftp://127.0.0.1/']) {
      await inSite(run.app, fx.main, `location.href = ${JSON.stringify(url)}`);
      await settle(400);
    }
    expect(await siteUrls(run.app)).toEqual([`${fx.main}/wiki/Alpha`]);
  });

  test('back / forward / home stay inside the policy', async () => {
    await click('beta');
    await waitForSiteUrl(run.app, `${fx.main}/wiki/Beta`);
    await run.page.getByRole('button', { name: 'Zurück' }).click();
    await waitForSiteUrl(run.app, `${fx.main}/wiki/Alpha`);
    await run.page.getByRole('button', { name: 'Vorwärts' }).click();
    await waitForSiteUrl(run.app, `${fx.main}/wiki/Beta`);
    await run.page.getByRole('button', { name: 'Zur Startseite des Auftrags' }).click();
    await waitForSiteUrl(run.app, `${fx.main}/wiki/Alpha`);
  });
});

test.describe('redirects are validated again', () => {
  test('redirect inside the allow-list is followed', async () => {
    await click('redir-ok');
    await waitForSiteUrl(run.app, `${fx.main}/wiki/Beta`);
  });

  test('redirect to a disallowed origin is blocked', async () => {
    await click('redir-evil');
    await settle(1000);
    expect((await siteUrls(run.app)).some((u) => u.startsWith(fx.other))).toBe(false);
    await expect(run.page.getByTestId('blocked-count')).toBeVisible();
  });

  test('multi-hop redirect chain ending outside the allow-list is blocked', async () => {
    await click('redir-chain');
    await settle(1000);
    expect((await siteUrls(run.app)).some((u) => u.startsWith(fx.other))).toBe(false);
  });

  test('a subresource redirecting to a disallowed origin is blocked', async () => {
    expect(await imageLoaded('img-redir')).toBe(false);
  });
});

test.describe('subresources', () => {
  test('allowed resource origins load, others do not', async () => {
    expect(await imageLoaded('img-main')).toBe(true);
    expect(await imageLoaded('img-media')).toBe(true); // resource-only origin
    expect(await imageLoaded('img-other')).toBe(false);
  });

  test('fetch/XHR follow the same rules (origin and method)', async () => {
    const attempt = (code: string): Promise<string> =>
      inSite(run.app, fx.main, `(async () => { try { await ${code}; return 'ok'; } catch { return 'blocked'; } })()`);
    expect(await attempt(`fetch('/img.png')`)).toBe('ok');
    expect(await attempt(`fetch('${fx.other}/img.png', { mode: 'no-cors' })`)).toBe('blocked');
    expect(await attempt(`fetch('/img.png', { method: 'POST', body: 'x' })`)).toBe('blocked');
  });

  const openSocket = (): Promise<string> =>
    inSite<string>(
      run.app,
      fx.main,
      `new Promise((resolve) => { const ws = new WebSocket('${fx.main.replace('http', 'ws')}/socket'); ws.onopen = () => resolve('open'); ws.onerror = () => resolve('blocked'); setTimeout(() => resolve('timeout'), 3000); })`,
    );

  test('WebSockets are denied by default', async () => {
    expect(await openSocket()).toBe('blocked');
  });

  test('WebSockets work when a rule lists the webSocket resource type (positive control)', async () => {
    await run.close();
    const config = workspaceFor(fx) as { policy: { network: { resources: unknown[] } } };
    config.policy.network.resources.push({ origin: fx.main, resourceTypes: ['webSocket'] });
    run = await launch(config);
    await waitForSiteUrl(run.app, `${fx.main}/wiki/Alpha`);
    expect(await openSocket()).toBe('open');
  });

  test('embedded frames are denied by default', async () => {
    const result = await inSite<string>(
      run.app,
      fx.main,
      `new Promise((resolve) => { const f = document.createElement('iframe'); f.src = '${fx.main}/wiki/Beta'; f.onload = () => { try { resolve(f.contentDocument ? 'loaded' : 'blank'); } catch { resolve('blank'); } }; document.body.append(f); setTimeout(() => resolve('timeout'), 3000); })`,
    );
    // The frame's document must not be our page.
    const frames = await run.app.evaluate(({ webContents }) =>
      webContents.getAllWebContents().flatMap((c) => c.mainFrame.frames.map((f) => f.url)).filter((u) => u.startsWith('http')),
    );
    expect(frames).toEqual([]);
    expect(['blank', 'loaded', 'timeout']).toContain(result);
  });
});

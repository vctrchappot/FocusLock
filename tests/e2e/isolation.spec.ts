import { expect, test } from '@playwright/test';
import { inSite, launch, waitForSiteUrl, workspaceFor } from './fixtures/app';
import { startFixture } from './fixtures/servers';

test('website panels do not share cookies or storage (session isolation)', async () => {
  const fx = await startFixture();
  const run = await launch(
    workspaceFor(fx, {
      layout: { type: 'horizontal-split' },
      panels: [
        { id: 'one', type: 'website', title: 'Eins', url: `${fx.main}/wiki/Alpha` },
        { id: 'two', type: 'website', title: 'Zwei', url: `${fx.main}/wiki/Beta` },
      ],
    }),
  );
  try {
    await expect(run.page.getByTestId('shell-ready')).toBeVisible();
    await waitForSiteUrl(run.app, `${fx.main}/wiki/Alpha`);
    await waitForSiteUrl(run.app, `${fx.main}/wiki/Beta`);
    await inSite(run.app, `${fx.main}/wiki/Alpha`, `document.cookie = 'secret=1; path=/'; localStorage.setItem('k', 'v')`);
    const seen = await inSite<{ cookie: string; storage: string | null }>(
      run.app,
      `${fx.main}/wiki/Beta`,
      `({ cookie: document.cookie, storage: localStorage.getItem('k') })`,
    );
    expect(seen).toEqual({ cookie: '', storage: null });
    const own = await inSite<string>(run.app, `${fx.main}/wiki/Alpha`, `document.cookie`);
    expect(own).toContain('secret=1');
  } finally {
    await run.close();
    await fx.close();
  }
});

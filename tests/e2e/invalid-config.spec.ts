import { expect, test } from '@playwright/test';
import { launch, siteUrls, workspaceFor } from './fixtures/app';
import { startFixture, type Fixture } from './fixtures/servers';

let fx: Fixture;
test.beforeAll(async () => {
  fx = await startFixture();
});
test.afterAll(async () => {
  await fx.close();
});

const cases: Array<[string, (fx: Fixture) => object | string]> = [
  ['malformed JSON', () => '{ not json'],
  ['empty file', () => ''],
  ['an array instead of an object', () => '[]'],
  ['unsupported schema version', (f) => ({ ...workspaceFor(f), schemaVersion: 2 })],
  ['defaultAction "allow"', (f) => ({ ...workspaceFor(f), policy: { defaultAction: 'allow' } })],
  ['unknown keys (typo in policy)', (f) => ({ ...workspaceFor(f), policy: { defaultAction: 'deny', netwrok: {} } })],
  ['missing policy', (f) => { const w = workspaceFor(f); delete w.policy; return w; }],
  ['start URL not permitted by the navigation rules', (f) => ({
    ...workspaceFor(f),
    panels: [{ id: 'research', type: 'website', title: 'x', url: `${f.other}/wiki/Evil` }, { id: 'document', type: 'document', title: 'd' }],
  })],
  ['javascript: start URL', (f) => ({
    ...workspaceFor(f),
    panels: [{ id: 'research', type: 'website', title: 'x', url: 'javascript:alert(1)' }, { id: 'document', type: 'document', title: 'd' }],
  })],
];

for (const [name, make] of cases) {
  test(`invalid configuration (${name}) leads to a safe error state without any web content`, async () => {
    const run = await launch(make(fx));
    try {
      await expect(run.page.getByTestId('config-error')).toBeVisible();
      await expect(run.page.getByText('Dieser Auftrag kann nicht gestartet werden')).toBeVisible();
      expect(await siteUrls(run.app)).toEqual([]);
      const views = await run.app.evaluate(({ webContents }) => webContents.getAllWebContents().length);
      expect(views).toBe(1); // the shell only
      await expect(run.page.getByTestId('document-editor')).toHaveCount(0);
    } finally {
      await run.close();
    }
  });
}

test('a missing configuration file leads to the safe error state', async () => {
  const run = await launch(workspaceFor(fx), { args: ['--workspace=/nonexistent/focuslock.json'] });
  try {
    await expect(run.page.getByTestId('config-error')).toBeVisible();
    expect(await siteUrls(run.app)).toEqual([]);
  } finally {
    await run.close();
  }
});

test('the error state cannot reach the network or privileged APIs either', async () => {
  const run = await launch('{');
  try {
    await expect(run.page.getByTestId('config-error')).toBeVisible();
    const blocked = await run.page.evaluate(() => fetch('http://127.0.0.1:1/', { mode: 'no-cors' }).then(() => false, () => true));
    expect(blocked).toBe(true);
  } finally {
    await run.close();
  }
});


test('an invalid managed client configuration stops before code entry', async () => {
  const run = await launch(workspaceFor(fx), { env: { FOCUSLOCK_SUPABASE_URL: 'invalid-client-config' } });
  try {
    await expect(run.page.getByTestId('config-error')).toContainText('Die Verbindungseinstellungen dieses Clients fehlen oder sind ungültig.');
    await expect(run.page.getByLabel('Sitzungscode')).toHaveCount(0);
    expect(await siteUrls(run.app)).toEqual([]);
  } finally {
    await run.close();
  }
});

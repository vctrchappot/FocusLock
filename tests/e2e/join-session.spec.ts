import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { generateKeyPair, signBundle } from '@focuslock/policy-bundle';
import { expect, test } from '@playwright/test';
import { launch, waitForSiteUrl, workspaceFor } from './fixtures/app';
import { startFixture } from './fixtures/servers';

test('only a verified session code starts the workspace', async () => {
  const fixture = await startFixture();
  const server = createServer();
  try {
    const key = await generateKeyPair('test');
    const workspaceId = randomUUID();
    const config = { ...workspaceFor(fixture), id: workspaceId };
    const { bundle } = await signBundle({ workspaceId, config, version: 1, issuedAt: new Date().toISOString() }, key);
    const codeId = randomUUID();
    const expiresAt = new Date(Date.now() + 60_000).toISOString();
    const requests: unknown[] = [];
    server.on('request', (request, response) => {
      expect(request.url).toBe('/rest/v1/rpc/redeem_session_code');
      expect(request.headers.apikey).toBe('sb_publishable_test');
      let body = '';
      request.setEncoding('utf8');
      request.on('data', (chunk: string) => { body += chunk; });
      request.on('end', () => {
        requests.push(JSON.parse(body));
        response.setHeader('Content-Type', 'application/json');
        const policy = requests.length === 1 ? { ...bundle, payload: { ...bundle.payload, version: 2 } } : bundle;
        response.end(JSON.stringify({ codeId, expiresAt, bundle: policy }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No test server address');

    const run = await launch(config, { env: {
      FOCUSLOCK_SUPABASE_URL: `http://127.0.0.1:${address.port}`,
      FOCUSLOCK_SUPABASE_KEY: 'sb_publishable_test',
      FOCUSLOCK_TRUSTED_KEYS: JSON.stringify([{ keyId: key.keyId, publicKey: key.publicKey }]),
    } });
    try {
      const code = run.page.getByLabel('Sitzungscode');
      const join = run.page.getByRole('button', { name: 'Beitreten' });
      await code.fill('abcd');
      await join.click();
      await expect(run.page.getByRole('alert')).toContainText('zehnstelligen Sitzungscode');
      expect(requests).toEqual([]);

      await code.fill('abcde-fghjk');
      await join.click();
      await expect(run.page.getByRole('alert')).toContainText('konnte nicht verifiziert werden');
      expect(await run.app.evaluate(({ webContents }) => webContents.getAllWebContents().length)).toBe(1);

      await join.click();
      await expect(run.page.getByTestId('shell-ready')).toBeVisible();
      await waitForSiteUrl(run.app, `${fixture.main}/wiki/Alpha`);
      expect(requests).toHaveLength(2);
      expect(requests[0]).toMatchObject({ p_code: 'ABCDEFGHJK', p_client_id: expect.any(String) });
      expect(requests[0]).toEqual(requests[1]);
    } finally {
      await run.close();
    }
  } finally {
    server.close();
    await fixture.close();
  }
});

import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { verifyBundle } from '@focuslock/policy-bundle';
import { expect, test } from '@playwright/test';
import { alert, backend, createFromTemplate, registerWithOrganisation, uniqueEmail } from './fixtures';

test.describe('anonymous visitors', () => {
  test('are sent to the login page from every application route', async ({ page }) => {
    for (const path of ['/', '/workspaces', '/workspaces/new', '/sessions', '/templates', '/settings', '/settings/client-config']) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/login$/);
    }
  });

  test('get a neutral message for wrong credentials', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('E-Mail').fill('nobody@example.test');
    await page.getByLabel('Passwort').fill('definitely wrong password');
    await page.getByRole('button', { name: 'Anmelden' }).click();
    await expect(alert(page)).toHaveText('E-Mail oder Passwort stimmen nicht.');
  });

  test('cannot choose a password shorter than the policy allows', async ({ page }) => {
    await page.goto('/login?mode=signup');
    await page.getByLabel('E-Mail').fill(uniqueEmail('short'));
    await page.getByLabel('Passwort').fill('short');
    await page.getByRole('button', { name: 'Konto erstellen' }).click();
    await expect(alert(page)).toContainText('mindestens 10 Zeichen');
  });
});

test('a teacher can publish a workspace and hand out a code that a client can verify', async ({ page, request }) => {
  const email = uniqueEmail('teacher');
  await registerWithOrganisation(page, email, 'Testschule');

  // Fresh organisation: the overview points at the first step.
  await expect(page.getByRole('link', { name: 'Arbeitsbereich erstellen' })).toBeVisible();

  const url = await createFromTemplate(page, 'Recherche mit Wikipedia');
  await expect(page.getByText('Gültig und veröffentlichbar')).toBeVisible();

  // Edit, save, reload: the draft is persisted.
  const name = page.getByLabel('Name', { exact: true });
  await name.fill('Industrialisierung Klasse 8');
  await expect(page.getByText('Ungespeicherte Änderungen')).toBeVisible();
  await page.getByRole('button', { name: 'Entwurf speichern' }).click();
  await expect(page.getByText('Entwurf gespeichert.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Industrialisierung Klasse 8');

  // Publish.
  await page.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(page.getByText('Version 1 veröffentlicht und signiert.')).toBeVisible();
  await expect(page.getByText('Version 1').first()).toBeVisible();

  // Re-publishing without changes is not offered; a change makes version 2 possible.
  await expect(page.getByRole('button', { name: 'Veröffentlichen' })).toBeDisabled();
  await page.getByLabel('Beschreibung').fill('Neue Beschreibung');
  await page.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(page.getByText('Version 2 veröffentlicht und signiert.')).toBeVisible();

  // Hand out a code for version 1.
  await page.goto('/sessions');
  await page.getByLabel('Version').selectOption({ label: 'Industrialisierung Klasse 8 · Version 1' });
  await page.getByRole('button', { name: 'Code erzeugen' }).click();
  const code = (await page.getByTestId('new-code').innerText()).trim();
  expect(code).toMatch(/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);

  // A student device redeems the code anonymously and can verify what it received.
  const { url: apiUrl, anonKey, trustedKeys } = await backend();
  const redeem = (clientId: string, c = code) =>
    request.post(`${apiUrl}/rest/v1/rpc/redeem_session_code`, { headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` }, data: { p_code: c, p_client_id: clientId } });
  const response = await redeem('11111111-1111-4111-8111-111111111111');
  expect(response.ok()).toBe(true);
  const body = (await response.json()) as { bundle: unknown };
  const verified = await verifyBundle(body.bundle, trustedKeys);
  expect(verified).toMatchObject({ ok: true, payload: { version: 1 } });
  if (verified.ok) {
    expect(verified.payload.config).toMatchObject({ name: 'Industrialisierung Klasse 8', schemaVersion: 1 });
    expect(verified.payload.workspaceId).toBe(url.split('/').pop());
  }

  // The same bundle is rejected when a client trusts a different key.
  const other = [{ keyId: trustedKeys[0]?.keyId ?? '', publicKey: 'A'.repeat(43) + '=' }];
  expect(await verifyBundle(body.bundle, other)).toMatchObject({ ok: false });

  // Revoking stops further redemptions.
  await page.goto('/sessions');
  await page.getByRole('button', { name: 'Widerrufen' }).first().click();
  await expect(page.getByText('Aktiv', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Widerrufen' })).toHaveCount(0);
  const afterRevoke = await redeem('22222222-2222-4222-8222-222222222222');
  expect(afterRevoke.ok()).toBe(false);
  expect(await afterRevoke.text()).toContain('code_revoked');
});

test('the builder blocks publishing an invalid workspace and explains why', async ({ page }) => {
  await registerWithOrganisation(page, uniqueEmail('invalid'), 'Fehlerschule');
  await createFromTemplate(page, 'Recherche mit Wikipedia');

  // Point the start page at a host that no rule allows.
  await page.getByLabel('Start-Adresse').fill('https://example.org/');
  await expect(page.getByText('Noch nicht veröffentlichbar')).toBeVisible();
  await expect(page.getByText(/durch keine Navigationsregel freigegeben/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Veröffentlichen' })).toBeDisabled();

  // One click derives the missing rules from the start addresses.
  await page.getByRole('button', { name: 'Aus Start-Adressen ableiten' }).click();
  await expect(page.getByText('Gültig und veröffentlichbar')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Veröffentlichen' })).toBeEnabled();
});

test('the builder host-dependency checker discovers missing CDN hosts and blocks metadata IPs', async ({ page }) => {
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(
      '<!doctype html><html><head><link rel="stylesheet" href="https://cdn.example.test/app.css"></head><body><img src="/local.png"><img src="https://img.example.test/hero.jpg"></body></html>',
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const fixtureUrl = `http://127.0.0.1:${port}/article`;

  try {
    await registerWithOrganisation(page, uniqueEmail('hostcheck'), 'Checkschule');
    await createFromTemplate(page, 'Recherche mit Wikipedia');

    await page.getByLabel('Start-Adresse').fill(fixtureUrl);
    await page.getByRole('button', { name: 'Aus Start-Adressen ableiten' }).click();
    await page.getByRole('button', { name: 'Abhängigkeiten prüfen' }).click();

    const results = page.getByTestId('host-check-results');
    await expect(results).toContainText('https://cdn.example.test');
    await expect(results).toContainText('https://img.example.test');
    await expect(results).toContainText(`Bereits erlaubt: http://127.0.0.1:${port}`);

    // One-click add for the first blocked resource origin.
    await results.getByRole('button', { name: 'Als Ressource erlauben' }).first().click();
    await expect(results.getByRole('button', { name: 'Hinzugefügt' })).toBeVisible();

    // Re-running reflects the newly added rule as already allowed.
    await page.getByRole('button', { name: 'Abhängigkeiten prüfen' }).click();
    await expect(results).toContainText('Bereits erlaubt:');
    await expect(results).toContainText('https://cdn.example.test');
    await expect(results).toContainText('1 blockiert');

    // Cloud metadata / private IPs remain rejected even in local test mode.
    await page.getByLabel('Start-Adresse').fill('http://169.254.169.254/latest/meta-data/');
    await page.getByRole('button', { name: 'Abhängigkeiten prüfen' }).click();
    await expect(results).toContainText('Abruf fehlgeschlagen');
    await expect(results).toContainText('Lokale und interne Netzwerkadressen werden nicht geprüft.');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('organisations are isolated from each other', async ({ browser }) => {
  const alice = await (await browser.newContext()).newPage();
  const bob = await (await browser.newContext()).newPage();
  await registerWithOrganisation(alice, uniqueEmail('alice'), 'Schule Alice');
  await registerWithOrganisation(bob, uniqueEmail('bob'), 'Schule Bob');

  const aliceUrl = await createFromTemplate(alice, 'Schreiben ohne Quellen');
  await alice.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(alice.getByText('Version 1 veröffentlicht und signiert.')).toBeVisible();

  // Bob guesses Alice's workspace URL.
  const response = await bob.goto(aliceUrl);
  expect(response?.status()).toBe(404);

  // Bob's lists show nothing of Alice's.
  await bob.goto('/workspaces');
  await expect(bob.getByText('Noch keine Arbeitsbereiche')).toBeVisible();
  await bob.goto('/sessions');
  await expect(bob.getByText('Veröffentliche zuerst einen Arbeitsbereich')).toBeVisible();
});

test('templates and member management', async ({ page }) => {
  await registerWithOrganisation(page, uniqueEmail('owner'), 'Vorlagenschule');
  await createFromTemplate(page, 'Lesen und in eigenen Worten schreiben');
  await page.getByRole('button', { name: 'Als Vorlage speichern' }).click();
  await expect(page.getByText(/Als Vorlage gespeichert/)).toBeVisible();
  await page.goto('/templates');
  await expect(page.getByRole('link', { name: 'Bearbeiten' })).toHaveCount(1);

  await page.goto('/settings');
  await expect(page.getByRole('link', { name: 'client-config.json herunterladen' })).toBeVisible();
  const configResponse = await page.request.get('/settings/client-config');
  expect(configResponse.status()).toBe(200);
  expect(configResponse.headers()['content-disposition']).toContain('client-config.json');
  const expected = await backend();
  const downloaded = (await configResponse.json()) as Record<string, unknown>;
  expect(downloaded).toEqual({
    backend: { url: expected.url, anonKey: expected.anonKey },
    trustedKeys: expected.trustedKeys,
  });
  expect(JSON.stringify(downloaded)).not.toContain('privateKey');

  await page.getByLabel('E-Mail-Adresse').fill('nobody-here@example.test');
  await page.getByRole('button', { name: 'Hinzufügen' }).click();
  await expect(alert(page)).toContainText('kein Konto');

  // The only owner cannot leave.
  await page.getByRole('button', { name: 'Verlassen' }).click();
  await expect(alert(page).first()).toContainText('mindestens eine Inhaberin');
});

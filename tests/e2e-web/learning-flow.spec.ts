import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { inSite, launch, waitForSiteUrl, workspaceFor } from '../e2e/fixtures/app';
import { startFixture, type Fixture } from '../e2e/fixtures/servers';
import { backend, createFromTemplate, registerWithOrganisation, uniqueEmail } from './fixtures';

let fixture: Fixture;
test.beforeAll(async () => { fixture = await startFixture(); });
test.afterAll(async () => { await fixture.close(); });

test('a teacher assigns a published workspace and receives the desktop submission', async ({ page, request, browser }) => {
  await registerWithOrganisation(page, uniqueEmail('learning'), 'Pilotschule');
  await createFromTemplate(page, 'Recherche mit Wikipedia');
  await page.getByText('JSON importieren', { exact: true }).click();
  await page.getByLabel('Konfiguration als JSON').fill(JSON.stringify(workspaceFor(fixture)));
  await page.getByRole('button', { name: 'Übernehmen' }).click();
  await page.getByRole('button', { name: 'Hinweis hinzufügen' }).click();
  await page.getByLabel('Titel des Hinweises').fill('Quellenarbeit');
  await page.getByLabel('Ab Minute').fill('0');
  await page.getByLabel('Hinweistext').fill('Prüfe Entstehungszeit und Perspektive.');
  await page.getByRole('button', { name: 'Hinweis hinzufügen' }).click();
  await page.getByLabel('Titel des Hinweises').nth(1).fill('Späterer Impuls');
  await page.getByLabel('Ab Minute').nth(1).fill('10');
  await page.getByLabel('Hinweistext').nth(1).fill('Geheimer Hinweistext erst ab Minute zehn.');
  await page.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(page.getByText('Version 1 veröffentlicht und signiert.')).toBeVisible();

  await page.getByRole('link', { name: 'Klassen', exact: true }).click();
  await page.getByLabel('Klassenname').fill('Klasse 8b');
  await page.getByRole('button', { name: 'Klasse erstellen' }).click();
  await page.getByRole('link', { name: 'Klasse 8b', exact: true }).click();
  await page.getByLabel('Aufgabentitel').fill('Quellen vergleichen');
  await page.getByRole('button', { name: 'Aufgabe erstellen' }).click();
  const codeOutput = page.getByTestId('new-code');
  await expect(codeOutput).toHaveText(/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
  const code = (await codeOutput.innerText()).trim();

  const { url, anonKey, trustedKeys } = await backend();
  const headers = { apikey: anonKey, Authorization: `Bearer ${anonKey}` };
  const unredeemed = {
    p_code: code.replace('-', ''),
    p_client_id: randomUUID(),
    p_panel_id: 'document',
    p_student_name: 'Unbekannt',
    p_body: 'Ein Beitrag ohne Einlösung.',
  };
  const rejected = await request.post(`${url}/rest/v1/rpc/submit_document`, { headers, data: unredeemed });
  expect(rejected.ok()).toBe(false);
  expect(await rejected.json()).toMatchObject({ message: 'submission_forbidden' });

  // Direct session redemption never exposes locked hint text in the signed bundle.
  const probeClientId = randomUUID();
  const redeemed = await request.post(`${url}/rest/v1/rpc/redeem_session_code`, {
    headers,
    data: { p_code: code.replace('-', ''), p_client_id: probeClientId },
  });
  expect(redeemed.ok()).toBe(true);
  const redeemedBody = await redeemed.text();
  expect(JSON.parse(redeemedBody)).toMatchObject({ hasHints: true });
  expect(redeemedBody).not.toContain('Geheimer Hinweistext erst ab Minute zehn.');
  expect(redeemedBody).not.toContain('Prüfe Entstehungszeit und Perspektive.');

  const run = await launch({}, { env: {
    FOCUSLOCK_SUPABASE_URL: url,
    FOCUSLOCK_SUPABASE_KEY: anonKey,
    FOCUSLOCK_TRUSTED_KEYS: JSON.stringify(trustedKeys),
  } });
  const text = 'Dampfmaschinen trieben die Industrialisierung voran.';
  try {
    await run.page.getByLabel('Sitzungscode').fill(code);
    await run.page.getByRole('button', { name: 'Beitreten' }).click();
    await expect(run.page.getByTestId('shell-ready')).toBeVisible();
    await run.page.getByRole('button', { name: 'Hinweise', exact: true }).click();
    const hints = run.page.getByRole('dialog', { name: 'Hinweise' });
    await expect(hints.getByText('Prüfe Entstehungszeit und Perspektive.')).toBeVisible();
    await expect(hints.getByText('Verfügbar ab Minute 10')).toBeVisible();
    await expect(hints.getByText('Geheimer Hinweistext erst ab Minute zehn.')).toHaveCount(0);
    await hints.getByRole('button', { name: 'Schliessen' }).click();
    const researchButton = run.page.getByRole('button', { name: 'Recherche', exact: true });
    const research = run.page.getByRole('dialog', { name: 'Recherche' });
    await waitForSiteUrl(run.app, `${fixture.main}/wiki/Alpha`);
    await researchButton.click();
    await research.getByRole('button', { name: 'Quelle merken: Alpha' }).click();
    await expect(research.getByText(`${fixture.main}/wiki/Alpha`, { exact: true })).toBeVisible();
    await research.getByRole('textbox', { name: 'Recherche-Notizen' }).fill('Privater Entwurf');
    await research.getByRole('button', { name: 'Notizen speichern' }).click();
    await expect(research.getByRole('status')).toHaveText('Lokal gespeichert');
    await research.getByRole('button', { name: 'Schliessen' }).click();
    await inSite(run.app, fixture.main, "document.querySelector('#beta').click()");
    await waitForSiteUrl(run.app, `${fixture.main}/wiki/Beta`);
    await researchButton.click();
    await research.getByRole('button', { name: 'Quelle merken: Beta' }).click();
    await expect(research.getByText(`${fixture.main}/wiki/Beta`, { exact: true })).toBeVisible();
    await research.getByRole('button', { name: 'Schliessen' }).click();

    await run.page.getByTestId('document-editor').click();
    await run.page.keyboard.type(text);
    await run.page.getByText('Dokument abgeben', { exact: true }).click();
    await run.page.getByLabel('Name für die Abgabe').fill('Lin Test');
    await run.page.getByRole('checkbox', { name: /Beta/ }).check();
    await expect(run.page.getByRole('checkbox', { name: /Alpha/ })).not.toBeChecked();
    await run.page.getByRole('button', { name: 'Text verbindlich abgeben' }).click();
    await expect(run.page.getByText('Dokument abgegeben', { exact: true })).toBeVisible();
  } finally {
    await run.close();
  }

  await page.getByRole('link', { name: /Quellen vergleichen/ }).click();
  await expect(page.getByRole('link', { name: 'Markdown exportieren' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'CSV exportieren' })).toBeVisible();
  const assignmentUrl = page.url();

  const mdExport = await page.request.get(`${assignmentUrl}/export?format=markdown`);
  expect(mdExport.status()).toBe(200);
  expect(mdExport.headers()['content-type']).toContain('text/markdown');
  expect(mdExport.headers()['content-disposition']).toContain('quellen-vergleichen-abgaben.md');
  const mdText = await mdExport.text();
  expect(mdText).toContain('# Quellen vergleichen');
  expect(mdText).toContain('## Lin Test');
  expect(mdText).toContain(text);
  expect(mdText).not.toContain('Privater Entwurf');

  const csvExport = await page.request.get(`${assignmentUrl}/export?format=csv`);
  expect(csvExport.status()).toBe(200);
  expect(csvExport.headers()['content-type']).toContain('text/csv');
  const csvText = await csvExport.text();
  expect(csvText.startsWith('\uFEFF')).toBe(true);
  expect(csvText).toContain('"Lin Test"');
  expect(csvText).toContain(text);

  await page.getByRole('link', { name: /Lin Test/ }).click();
  await expect(page.getByText(text)).toHaveText(`${text} Quellen 1. Beta — ${fixture.main}/wiki/Beta`);
  await expect(page.getByText('Privater Entwurf')).toHaveCount(0);
  const submissionUrl = page.url();

  const other = await browser.newContext();
  try {
    const outsider = await other.newPage();
    await registerWithOrganisation(outsider, uniqueEmail('outsider'), 'Andere Schule');
    const response = await outsider.goto(submissionUrl);
    expect(response?.status()).toBe(404);
    await expect(outsider.getByText(text)).toHaveCount(0);

    const outsiderExport = await other.request.get(`${assignmentUrl}/export?format=csv`);
    expect(outsiderExport.status()).toBe(404);
  } finally {
    await other.close();
  }
});

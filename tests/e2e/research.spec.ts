import { expect, test } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inSite, launch, shellCommand, siteUrls, waitForSiteUrl, workspaceFor, writeOsClipboard } from './fixtures/app';
import { startFixture } from './fixtures/servers';

test('research survives a restart and reopening sources respects the current policy', async () => {
  const fixture = await startFixture();
  const userData = mkdtempSync(join(tmpdir(), 'focuslock-research-'));
  const workspace = workspaceFor(fixture);
  try {
    const run = await launch(workspace, { userData });
    try {
      const alpha = `${fixture.main}/wiki/Alpha`;
      const beta = `${fixture.main}/wiki/Beta`;
      await waitForSiteUrl(run.app, alpha);
      await inSite(run.app, fixture.main, "document.querySelector('#beta').click()");
      await waitForSiteUrl(run.app, beta);
      const showResearch = run.page.getByRole('button', { name: 'Recherche', exact: true });
      await showResearch.click();
      const sheet = run.page.getByRole('dialog', { name: 'Recherche' });
      const note = sheet.getByRole('textbox', { name: 'Recherche-Notizen' });
      await note.fill('Eigene Beobachtung');
      await writeOsClipboard(run.app, 'EXTERN');
      await note.focus();
      await shellCommand(run.app, 'paste');
      await expect(note).toHaveValue('Eigene Beobachtung');
      await sheet.getByRole('button', { name: 'Notizen speichern' }).click();
      await expect(sheet.getByRole('status')).toHaveText('Lokal gespeichert');

      const addBeta = sheet.getByRole('button', { name: 'Quelle merken: Beta' });
      await addBeta.click();
      await expect(sheet.getByText(beta, { exact: true })).toBeVisible();
      await addBeta.click();
      await expect(sheet.getByText(beta, { exact: true })).toHaveCount(1);

      await sheet.getByRole('button', { name: 'Schliessen' }).click();
      await run.page.getByRole('button', { name: 'Zur Startseite des Auftrags' }).click();
      await waitForSiteUrl(run.app, alpha);
      await showResearch.click();
      await sheet.getByRole('button', { name: 'Quelle öffnen: Beta' }).click();
      await expect(sheet).toBeHidden();
      await waitForSiteUrl(run.app, beta);
    } finally {
      await run.close();
    }

    const restricted = workspaceFor(fixture, {
      policy: {
        defaultAction: 'deny',
        network: {
          navigation: [{ id: 'nav', origin: fixture.main, paths: ['/wiki/Alpha'] }],
          resources: [{ origin: fixture.main }, { origin: fixture.media }],
        },
      },
    });
    const resumed = await launch(restricted, { userData });
    try {
      const alpha = `${fixture.main}/wiki/Alpha`;
      await waitForSiteUrl(resumed.app, alpha);
      await resumed.page.getByRole('button', { name: 'Recherche', exact: true }).click();
      const sheet = resumed.page.getByRole('dialog', { name: 'Recherche' });
      await expect(sheet.getByRole('textbox', { name: 'Recherche-Notizen' })).toHaveValue('Eigene Beobachtung');
      await sheet.getByRole('button', { name: 'Quelle öffnen: Beta' }).click();
      await expect(sheet.getByRole('alert')).toContainText('nicht geöffnet');
      expect(await siteUrls(resumed.app)).toEqual([alpha]);
      await sheet.getByRole('button', { name: 'Quelle entfernen: Beta' }).click();
      await expect(sheet.getByText('Noch keine Quellen gespeichert.')).toBeVisible();
    } finally {
      await resumed.close();
    }
  } finally {
    rmSync(userData, { recursive: true, force: true });
    await fixture.close();
  }
});

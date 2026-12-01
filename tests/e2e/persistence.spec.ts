import { expect, test } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { copyFromSite, launch, shellCommand, waitForSiteUrl, workspaceFor } from './fixtures/app';
import { startFixture } from './fixtures/servers';

test('documents are autosaved locally and the clipboard budget survives a restart', async () => {
  const fx = await startFixture();
  const userData = mkdtempSync(join(tmpdir(), 'focuslock-persist-'));
  const config = workspaceFor(fx);
  try {
    let run = await launch(config, { userData });
    await expect(run.page.getByTestId('shell-ready')).toBeVisible();
    await waitForSiteUrl(run.app, `${fx.main}/wiki/Alpha`);
    const editor = run.page.getByTestId('document-editor');
    await editor.click();
    await run.page.keyboard.type('Gespeicherter Text');
    await expect(run.page.getByTestId('save-state')).toContainText('Lokal gespeichert');
    await copyFromSite(run.app, fx.main, 'one');
    await editor.click();
    await shellCommand(run.app, 'paste');
    await expect(run.page.getByTestId('clipboard-budget')).toContainText('2 / 3');
    await expect(run.page.getByTestId('save-state')).toContainText('Lokal gespeichert');
    await run.close();

    run = await launch(config, { userData });
    await expect(run.page.getByTestId('shell-ready')).toBeVisible();
    await expect(run.page.getByTestId('document-editor')).toContainText('Gespeicherter Text');
    await expect(run.page.getByTestId('document-editor')).toContainText('Industrialisierung');
    await expect(run.page.getByTestId('clipboard-budget')).toContainText('2 / 3'); // not reset by restarting
    await run.close();

    run = await launch(config, { userData, args: ['--reset-session'] });
    await expect(run.page.getByTestId('shell-ready')).toBeVisible();
    await expect(run.page.getByTestId('clipboard-budget')).toContainText('3 / 3');
    await expect(run.page.getByTestId('document-editor')).not.toContainText('Gespeicherter Text');
    await run.close();
  } finally {
    rmSync(userData, { recursive: true, force: true });
    await fx.close();
  }
});

test('the session timer keeps running across restarts', async () => {
  const fx = await startFixture();
  const userData = mkdtempSync(join(tmpdir(), 'focuslock-timer-'));
  try {
    let run = await launch(workspaceFor(fx), { userData });
    await expect(run.page.getByTestId('timer')).toContainText(/4[45]:\d\d/);
    await run.close();
    await new Promise((r) => setTimeout(r, 2200));
    run = await launch(workspaceFor(fx), { userData });
    await expect(run.page.getByTestId('timer')).toContainText(/44:(5\d|4\d)/);
    await run.close();
  } finally {
    rmSync(userData, { recursive: true, force: true });
    await fx.close();
  }
});

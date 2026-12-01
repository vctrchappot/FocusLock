import { expect, test } from '@playwright/test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './fixtures/app';
import type {} from "../../apps/desktop/src/renderer/global";


test('hint text stays in main until it unlocks in an already open sheet', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'focuslock-hints-'));
  const workspaceId = 'timed-hints';
  const session = join(userData, 'sessions', workspaceId);
  mkdirSync(session, { recursive: true });
  const config = {
    schemaVersion: 1,
    id: workspaceId,
    name: 'Hinweise testen',
    layout: { type: 'single' },
    panels: [{ type: 'document', id: 'document', title: 'Dokument' }],
    policy: { defaultAction: 'deny' },
    hints: [
      { afterMinutes: 0, title: 'Einstieg', text: 'Formuliere eine Frage.' },
      { afterMinutes: 1, title: 'Weiterdenken', text: 'Vergleiche zwei Gegenbeispiele.' },
    ],
  };

  try {
    const startedAt = Date.now();
    writeFileSync(join(session, 'session.json'), JSON.stringify({ startedAt, ledger: { wordsTransferred: 0 } }));
    const run = await launch(config, { userData });
    try {
      // Make the one-minute boundary deterministic without waiting a full minute.
      await run.app.evaluate((_electron, startedAt) => {
        const actualNow = Date.now;
        const offset = startedAt + 56_000 - actualNow();
        Date.now = () => actualNow() + offset;
      }, startedAt);
      const state = await run.page.evaluate(async () => JSON.stringify(await window.focuslock.getState()));
      expect(state).not.toContain('Vergleiche zwei Gegenbeispiele.');
      const snapshot = await run.page.evaluate(() => window.focuslock.getHints());
      expect(snapshot.items[1]).toEqual({ status: 'locked', afterMinutes: 1 });

      await run.page.getByRole('button', { name: 'Hinweise', exact: true }).click();
      const sheet = run.page.getByRole('dialog', { name: 'Hinweise' });
      await expect(sheet.getByText('Formuliere eine Frage.')).toBeVisible();
      await expect(sheet.getByText('Verfügbar ab Minute 1')).toBeVisible();
      await expect(sheet.getByText('Weiterdenken')).toHaveCount(0);
      await expect(sheet.getByText('Vergleiche zwei Gegenbeispiele.')).toBeVisible();
    } finally {
      await run.close();
    }

    const resumed = await launch(config, { userData });
    try {
      await resumed.app.evaluate((_electron, startedAt) => {
        Date.now = () => startedAt + 61_000;
      }, startedAt);
      const resumedState = await resumed.page.evaluate(() => window.focuslock.getState());
      expect(resumedState).toMatchObject({ status: 'ready', startedAt });
      await resumed.page.getByRole('button', { name: 'Hinweise', exact: true }).click();
      await expect(resumed.page.getByText('Vergleiche zwei Gegenbeispiele.')).toBeVisible();
    } finally {
      await resumed.close();
    }
  } finally {
    rmSync(userData, { recursive: true, force: true });
  }
});

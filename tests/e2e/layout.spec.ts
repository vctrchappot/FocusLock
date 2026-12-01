import { expect, test } from '@playwright/test';
import { launch, settle, waitForSiteUrl, workspaceFor, type Launched } from './fixtures/app';
import { startFixture, type Fixture } from './fixtures/servers';

let fx: Fixture;
let run: Launched;

test.beforeEach(async () => {
  fx = await startFixture();
  run = await launch(workspaceFor(fx));
  await expect(run.page.getByTestId('shell-ready')).toBeVisible();
  await waitForSiteUrl(run.app, `${fx.main}/wiki/Alpha`);
  await settle(400);
});
test.afterEach(async () => {
  await run.close();
  await fx.close();
});

interface Box { x: number; y: number; width: number; height: number }
const slotBox = async (): Promise<Box> => (await run.page.getByTestId('slot-research').boundingBox()) as Box;
const siteBounds = (): Promise<{ bounds: Box; visible: boolean }> =>
  run.app.evaluate(({ webContents, BrowserWindow }) => {
    const site = webContents.getAllWebContents().find((c) => c.getURL().startsWith('http'));
    // The site view is a child of the window's content view.
    const window = BrowserWindow.getAllWindows()[0];
    const view = window?.contentView.children.find((child) => (child as unknown as { webContents?: unknown }).webContents === site);
    if (!view) throw new Error('site view not found');
    return { bounds: view.getBounds(), visible: view.getVisible() };
  });

test('shows the website and the editor side by side', async () => {
  const slot = await slotBox();
  const editor = (await run.page.getByTestId('document-editor').boundingBox()) as Box;
  expect(slot.x + slot.width).toBeLessThanOrEqual(editor.x);
  expect(Math.abs(slot.y - editor.y)).toBeLessThan(80);
});

test('the native site view is positioned exactly over its slot', async () => {
  const slot = await slotBox();
  const { bounds, visible } = await siteBounds();
  expect(visible).toBe(true);
  expect(bounds.x).toBe(Math.round(slot.x));
  expect(bounds.y).toBe(Math.round(slot.y));
  expect(Math.abs(bounds.width - slot.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(bounds.height - slot.height)).toBeLessThanOrEqual(1);
});

test('panels can be resized by dragging the divider; the site view follows', async () => {
  const before = await slotBox();
  const divider = (await run.page.getByTestId('divider').boundingBox()) as Box;
  const cx = divider.x + divider.width / 2;
  const cy = divider.y + divider.height / 2;
  await run.page.mouse.move(cx, cy);
  await run.page.mouse.down();
  await expect.poll(async () => (await siteBounds()).visible).toBe(false);
  await run.page.mouse.move(cx + 200, cy, { steps: 8 });
  await run.page.mouse.up();
  await expect.poll(async () => (await slotBox()).width).toBeGreaterThan(before.width + 150);
  await expect.poll(async () => (await siteBounds()).visible).toBe(true);
  const after = await slotBox();
  const { bounds } = await siteBounds();
  expect(Math.abs(bounds.width - after.width)).toBeLessThanOrEqual(1);
});

test('panels can be resized with the keyboard and the ratio is clamped', async () => {
  const before = await slotBox();
  await run.page.getByTestId('divider').focus();
  for (let i = 0; i < 5; i += 1) await run.page.keyboard.press('ArrowLeft');
  await settle(300);
  expect((await slotBox()).width).toBeLessThan(before.width - 40);
  await run.page.keyboard.press('Home');
  await settle(300);
  const min = await slotBox();
  const total = min.width + ((await run.page.getByTestId('document-editor').boundingBox()) as Box).width;
  expect(min.width / total).toBeLessThan(0.2);
  await expect(run.page.getByTestId('divider')).toHaveAttribute('aria-valuenow', '15');
});

test('the site view follows window resizes', async () => {
  await run.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(1100, 700));
  await settle(500);
  const slot = await slotBox();
  const { bounds } = await siteBounds();
  expect(Math.abs(bounds.width - slot.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(bounds.height - slot.height)).toBeLessThanOrEqual(1);
});

test('overlays suspend the native view so they are never covered', async () => {
  await run.page.getByTestId('show-rules').click();
  const sheet = run.page.getByTestId('rules-sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText('127.0.0.1');
  await expect(sheet).toContainText('höchstens 1 Wort');
  await settle(300);
  expect((await siteBounds()).visible).toBe(false);
  await run.page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await settle(300);
  expect((await siteBounds()).visible).toBe(true);
});

test('shows title, mode and a running timer', async () => {
  await expect(run.page.getByTestId('assignment-title')).toHaveText('E2E Auftrag');
  await expect(run.page.getByTestId('session-mode')).toHaveText('Fokussiert');
  await expect(run.page.getByTestId('timer')).toContainText(/4[45]:\d\d/);
});

test('the site panel header shows the current host', async () => {
  await expect(run.page.getByTestId('site-host')).toContainText('127.0.0.1');
});

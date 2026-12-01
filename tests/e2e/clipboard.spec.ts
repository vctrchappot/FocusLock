import { expect, test } from '@playwright/test';
import { copyFromSite, inSite, launch, readOsClipboard, settle, shellCommand, waitForSiteUrl, workspaceFor, writeOsClipboard, writeRichOsClipboard, type Launched } from './fixtures/app';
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

const editor = () => run.page.getByTestId('document-editor');
const status = () => run.page.getByTestId('status-message');
const budget = () => run.page.getByTestId('clipboard-budget');

/** What Cmd/Ctrl+V and the Edit menu do: the native "paste" command on the shell's focused editor. */
async function paste(): Promise<void> {
  await editor().click();
  await shellCommand(run.app, 'paste');
}
const osClipboard = (): Promise<string> => readOsClipboard(run.app);

test.describe('source to editor: single word limit', () => {
  test('one word can be copied and pasted', async () => {
    await copyFromSite(run.app, fx.main, 'one');
    await expect(status()).toContainText('Kopiert: 1 Wort');
    await paste();
    await expect(editor()).toContainText('Industrialisierung');
    await expect(status()).toContainText('Eingefügt: 1 Wort. Restbudget: 2 Wörter');
    await expect(budget()).toContainText('2 / 3');
  });

  test('a selection of several words is refused and nothing can be pasted afterwards', async () => {
    await copyFromSite(run.app, fx.main, 'two'); // "Industrielle Revolution"
    await expect(status()).toContainText('Zu viel markiert');
    await paste();
    await expect(status()).toContainText('Zwischenablage ist leer');
    await expect(editor()).not.toContainText('Industrielle');
  });

  test('a refused copy clears an earlier accepted clip', async () => {
    await copyFromSite(run.app, fx.main, 'one');
    await copyFromSite(run.app, fx.main, 'two');
    await paste();
    await expect(editor()).not.toContainText('Industrialisierung');
  });

  test('the cumulative budget is enforced', async () => {
    await copyFromSite(run.app, fx.main, 'one');
    for (let i = 1; i <= 3; i += 1) {
      await paste();
      await expect(budget()).toContainText(`${3 - i} / 3`);
    }
    await paste();
    await expect(status()).toContainText('Kopierbudget ist aufgebraucht');
    const words = await editor().innerText();
    expect(words.match(/Industrialisierung/g)).toHaveLength(3);
  });

  test('cut in a source page neither transfers text nor writes the OS clipboard', async () => {
    await writeOsClipboard(run.app, 'SENTINEL');
    await copyFromSite(run.app, fx.main, 'one', 'cut');
    await settle(500);
    await paste();
    await expect(editor()).not.toContainText('Industrialisierung');
    expect(await osClipboard()).toBe('SENTINEL');
  });
});

test.describe('the operating-system clipboard is not part of the workspace', () => {
  test('copying in a source does not write the OS clipboard', async () => {
    await writeOsClipboard(run.app, 'SENTINEL');
    await copyFromSite(run.app, fx.main, 'one');
    await expect(status()).toContainText('Kopiert: 1 Wort'); // the whole copy chain has run
    await settle(500); // native clipboard writes are asynchronous
    expect(await osClipboard()).toBe('SENTINEL');
  });

  test('external clipboard content cannot be pasted into the editor', async () => {
    await writeOsClipboard(run.app, 'EXTERNAL TEXT FROM ANOTHER APP');
    await paste();
    await expect(editor()).not.toContainText('EXTERNAL');
    await expect(status()).toContainText('Zwischenablage ist leer');
  });

  test('external HTML and images on the OS clipboard are ignored too', async () => {
    await writeRichOsClipboard(run.app, run.page, '<p><b>rich</b> EXTERNAL</p>', 'rich EXTERNAL');
    await paste();
    await expect(editor()).not.toContainText('EXTERNAL');
  });

  test('external text cannot be pasted into a source page', async () => {
    await writeOsClipboard(run.app, 'EXTERNAL');
    await inSite(run.app, fx.main, `document.getElementById('field').focus()`);
    await run.app.evaluate(({ webContents }, prefix) => {
      const wc = webContents.getAllWebContents().find((c) => c.getURL().startsWith(prefix));
      wc?.focus();
      wc?.paste();
    }, fx.main);
    await settle(400);
    expect(await inSite<string>(run.app, fx.main, `document.getElementById('field').value`)).toBe('');
  });

  test('a source page cannot write the OS clipboard via the async clipboard API', async () => {
    await writeOsClipboard(run.app, 'SENTINEL');
    await inSite(run.app, fx.main, `navigator.clipboard.writeText('PAGE').catch(() => undefined)`);
    await settle(300);
    expect(await osClipboard()).toBe('SENTINEL');
  });
});

test.describe('editor interactions cannot bypass the controlled clipboard', () => {
  test('dropping external text into the editor is blocked', async () => {
    await editor().click();
    await run.page.evaluate(() => {
      const target = document.querySelector('[data-testid="document-editor"]') as HTMLElement;
      const data = new DataTransfer();
      data.setData('text/plain', 'DROPPED TEXT');
      data.setData('text/html', '<p>DROPPED TEXT</p>');
      target.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
    });
    await expect(editor()).not.toContainText('DROPPED');
  });

  test('paste events carrying data are ignored (clipboardData is never read)', async () => {
    await editor().click();
    await run.page.evaluate(() => {
      const target = document.querySelector('[data-testid="document-editor"]') as HTMLElement;
      const data = new DataTransfer();
      data.setData('text/plain', 'PASTED VIA EVENT');
      target.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    });
    await settle(300);
    await expect(editor()).not.toContainText('PASTED VIA EVENT');
  });

  test('beforeinput of type insertFromPaste is cancelled', async () => {
    await editor().click();
    const cancelled = await run.page.evaluate(() => {
      const target = document.querySelector('[data-testid="document-editor"]') as HTMLElement;
      const event = new InputEvent('beforeinput', { inputType: 'insertFromPaste', data: 'INJECTED', bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(cancelled).toBe(true);
    await expect(status()).toContainText('Einfügen ist hier deaktiviert');
  });

  test('burst insertText events are cancelled and reported in the status bar', async () => {
    await editor().click();
    const cancelled = await run.page.evaluate(() => {
      const target = document.querySelector('[data-testid="document-editor"]') as HTMLElement;
      const event = new InputEvent('beforeinput', {
        inputType: 'insertText',
        data: 'Dieser ganze Absatz stammt aus einem Text-Expander.',
        bubbles: true,
        cancelable: true,
      });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(cancelled).toBe(true);
    await expect(status()).toContainText('Grosse Texteingaben in einem Schritt sind deaktiviert');
  });

  test('typing works normally', async () => {
    await editor().click();
    await run.page.keyboard.type('Ein eigener Satz.');
    await expect(editor()).toContainText('Ein eigener Satz.');
    await expect(run.page.getByTestId('word-count')).toContainText('3 Wörter');
  });
});

test.describe('editor to editor', () => {
  test('own text can be copied, cut and pasted without touching the budget', async () => {
    await editor().click();
    await run.page.keyboard.type('Mein eigener Text');
    await run.page.keyboard.press('ControlOrMeta+A');
    await shellCommand(run.app, 'copy');
    await run.page.keyboard.press('End');
    await run.page.keyboard.type(' | ');
    await shellCommand(run.app, 'paste');
    await expect(editor()).toContainText('Mein eigener Text | Mein eigener Text');
    await expect(budget()).toContainText('3 / 3');
    expect(await osClipboard()).not.toContain('Mein eigener Text');
  });

  test('cut removes the text and paste restores it', async () => {
    await editor().click();
    await run.page.keyboard.type('verschiebbar');
    await run.page.keyboard.press('ControlOrMeta+A');
    await shellCommand(run.app, 'cut');
    await expect(editor()).not.toContainText('verschiebbar');
    await shellCommand(run.app, 'paste');
    await expect(editor()).toContainText('verschiebbar');
  });
});

test.describe('editor to editor can be disabled by policy', () => {
  test('copy is refused and cut leaves the text in place', async () => {
    await run.close();
    run = await launch(
      workspaceFor(fx, {
        policy: {
          defaultAction: 'deny',
          network: { navigation: [{ origin: fx.main, paths: ['/wiki/*'] }], resources: [{ origin: fx.main }] },
          clipboard: { editorToEditor: { mode: 'disabled' } },
        },
      }),
    );
    await expect(editor()).toBeVisible();
    await editor().click();
    await run.page.keyboard.type('bleibt');
    await run.page.keyboard.press('ControlOrMeta+A');
    await shellCommand(run.app, 'cut');
    await expect(status()).toContainText('Auch eigener Text');
    await expect(editor()).toContainText('bleibt');
  });
});

/**
 * Preload for UNTRUSTED website panels.
 *
 * It exposes nothing to the page (no contextBridge). It only runs in the isolated world and
 * listens to DOM events there; the page cannot see, call, or tamper with this code. The listeners
 * are registered at document start in the capture phase on `window`, so they run before any page
 * script can stop propagation.
 *
 *  - copy:  the native clipboard write is cancelled; the selected text goes to the main process,
 *           which decides (policy) whether it enters the workspace's virtual clipboard.
 *  - cut/paste/drop/dragstart: cancelled. Nothing external may be pasted into or dragged out of a source page.
 *
 * Synthetic events (`isTrusted === false`, e.g. `document.execCommand('copy')` from page script)
 * are cancelled without forwarding anything.
 */
import { ipcRenderer } from 'electron';
import { IPC } from '../shared/ipc';

function cancel(event: Event): void {
  event.preventDefault();
  event.stopImmediatePropagation();
}

function selectedText(): string {
  const active = document.activeElement;
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
    if (active instanceof HTMLInputElement && active.type === 'password') return '';
    const { selectionStart, selectionEnd } = active;
    if (selectionStart !== null && selectionEnd !== null && selectionEnd > selectionStart) {
      return active.value.slice(selectionStart, selectionEnd);
    }
  }
  return window.getSelection()?.toString() ?? '';
}

function blocked(input: 'paste' | 'drop' | 'drag', event: Event): void {
  cancel(event);
  if (event.isTrusted) ipcRenderer.send(IPC.siteInputBlocked, { input });
}

window.addEventListener(
  'copy',
  (event) => {
    cancel(event);
    if (!event.isTrusted) return;
    const text = selectedText();
    if (text !== '') ipcRenderer.send(IPC.siteCopy, { text });
  },
  true,
);
window.addEventListener('cut', cancel, true);
window.addEventListener('paste', (event) => blocked('paste', event), true);
window.addEventListener('drop', (event) => blocked('drop', event), true);
window.addEventListener('dragstart', (event) => blocked('drag', event), true);

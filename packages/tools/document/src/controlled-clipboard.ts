import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { classifyBlockedBeforeInput, normalizeTransferText, type BlockedInputReason } from './input-guard';

/**
 * Connection to the workspace's virtual clipboard. Implemented by the host (the desktop shell
 * forwards to the main process, which evaluates the clipboard policy).
 */
export interface DocumentClipboardBridge {
  copy(text: string): Promise<{ allowed: boolean }>;
  paste(): Promise<{ allowed: boolean; text?: string | undefined }>;
}

export interface ControlledClipboardOptions {
  bridge: DocumentClipboardBridge;
  /** Moving/copying the student's own text inside the editor (policy: editorToEditor). */
  allowInternalTransfer: boolean;
  onExternalInputBlocked: (input: BlockedInputReason) => void;
}

function selectedText(view: EditorView): string {
  const { from, to, empty } = view.state.selection;
  return empty ? '' : view.state.doc.textBetween(from, to, '\n\n', '\n');
}

/**
 * Routes every clipboard-like interaction of the editor through the virtual clipboard and
 * never touches the operating-system clipboard:
 *
 *  - copy / cut: default prevented (nothing is written to the OS clipboard); the text goes to the bridge.
 *  - paste: default prevented (`event.clipboardData` is never read); text comes from the bridge only.
 *  - drop: only the editor's own drags are accepted; anything else is cancelled.
 *  - beforeinput: paste/yank/external-drop input types are cancelled as a second net.
 */
export const ControlledClipboard = Extension.create<ControlledClipboardOptions>({
  name: 'controlledClipboard',

  addProseMirrorPlugins() {
    const { bridge, allowInternalTransfer, onExternalInputBlocked } = this.options;
    return [
      new Plugin({
        key: new PluginKey('controlledClipboard'),
        props: {
          handleDOMEvents: {
            copy(view, event) {
              event.preventDefault();
              const text = selectedText(view);
              if (text !== '') void bridge.copy(text);
              return true;
            },
            cut(view, event) {
              event.preventDefault();
              const text = selectedText(view);
              if (text === '') return true;
              const { from, to } = view.state.selection;
              const doc = view.state.doc;
              void bridge.copy(text).then((result) => {
                // Only remove the text if the copy was accepted and nothing changed meanwhile.
                if (result.allowed && view.state.doc === doc) view.dispatch(view.state.tr.deleteRange(from, to));
              });
              return true;
            },
            paste(view, event) {
              event.preventDefault();
              void bridge.paste().then((result) => {
                if (result.allowed && result.text !== undefined) view.pasteText(normalizeTransferText(result.text));
              });
              return true;
            },
            drop(view, event) {
              if (allowInternalTransfer && view.dragging) return false;
              event.preventDefault();
              onExternalInputBlocked('drop');
              return true;
            },
            dragstart(_view, event) {
              if (allowInternalTransfer) return false;
              event.preventDefault();
              return true;
            },
            beforeinput(view, event) {
              const blocked = classifyBlockedBeforeInput(event, {
                internalDrag: allowInternalTransfer && view.dragging !== null,
              });
              if (!blocked) return false;
              event.preventDefault();
              onExternalInputBlocked(blocked);
              return true;
            },
          },
        },
      }),
    ];
  },
});

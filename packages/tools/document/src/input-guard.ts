/**
 * `beforeinput` input types that insert text which did not come from the keyboard/IME of the user:
 * clipboard, kill-ring and dropped content. They are cancelled regardless of which UI path (menu,
 * context menu, shortcut, accessibility API) produced them, so that "alternative interaction paths"
 * cannot bypass the controlled clipboard.
 *
 * `insertText`, `insertCompositionText`, `insertFromComposition`, `insertTranscription` (dictation)
 * and all delete/format/history types stay allowed. See docs/security/limitations.md for what this
 * cannot cover (OS-level input injection, macros, hardware keyboards that "type" text).
 */
const ALWAYS_BLOCKED = new Set(['insertFromPaste', 'insertFromPasteAsQuotation', 'insertFromYank']);
const DROP = 'insertFromDrop';

export function isBlockedInputType(inputType: string, { internalDrag }: { internalDrag: boolean }): boolean {
  if (ALWAYS_BLOCKED.has(inputType)) return true;
  if (inputType === DROP) return !internalDrag;
  return false;
}

/** Newlines in pasted plain text become paragraph breaks via ProseMirror's text parser; this only trims. */
export function normalizeTransferText(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

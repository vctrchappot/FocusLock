import { countWords } from '@focuslock/clipboard';

/**
 * `beforeinput` input types that insert text which did not come from the keyboard/IME of the user:
 * clipboard, kill-ring and dropped content. They are cancelled regardless of which UI path (menu,
 * context menu, shortcut, accessibility API) produced them, so that "alternative interaction paths"
 * cannot bypass the controlled clipboard.
 *
 * Additionally, single `insertText` events that inject a large burst of text (text expanders,
 * macro tools, programmatic bulk insertion) are cancelled when they exceed the character or word
 * threshold or contain line breaks. Normal typing (1 character per event), IME composition
 * (`isComposing`, `insertCompositionText`, `insertFromComposition`), dictation
 * (`insertTranscription`) and delete/format/history types stay allowed.
 *
 * See docs/security/limitations.md for what this still cannot cover (character-by-character typing
 * or hardware keyboards that emit single keystrokes).
 */
const ALWAYS_BLOCKED = new Set(['insertFromPaste', 'insertFromPasteAsQuotation', 'insertFromYank']);
const DROP = 'insertFromDrop';

/** Maximum characters accepted in a single non-composing `insertText` event. */
export const MAX_SINGLE_INSERT_CHARS = 40;
/** Maximum words accepted in a single non-composing `insertText` event. */
export const MAX_SINGLE_INSERT_WORDS = 3;

export type BlockedInputReason = 'paste' | 'drop' | 'burst';

export interface BeforeInputLike {
  readonly inputType: string;
  readonly data?: string | null;
  readonly isComposing?: boolean;
  readonly dataTransfer?: { getData(format: string): string } | null;
}

export function isBurstInsertText(text: string): boolean {
  if (text.length <= 1) return false;
  if (/[\r\n]/.test(text)) return true;
  if (text.length > MAX_SINGLE_INSERT_CHARS) return true;
  if (countWords(text) > MAX_SINGLE_INSERT_WORDS) return true;
  return false;
}

export function classifyBlockedBeforeInput(
  event: BeforeInputLike,
  { internalDrag }: { internalDrag: boolean },
): BlockedInputReason | null {
  if (ALWAYS_BLOCKED.has(event.inputType)) return 'paste';
  if (event.inputType === DROP) return internalDrag ? null : 'drop';
  if (event.inputType === 'insertText' && !event.isComposing) {
    const text = event.data ?? event.dataTransfer?.getData('text/plain') ?? '';
    if (isBurstInsertText(text)) return 'burst';
  }
  return null;
}

export function isBlockedInputType(inputType: string, { internalDrag }: { internalDrag: boolean }): boolean {
  return classifyBlockedBeforeInput({ inputType }, { internalDrag }) !== null;
}

/** Newlines in pasted plain text become paragraph breaks via ProseMirror's text parser; this only trims. */
export function normalizeTransferText(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

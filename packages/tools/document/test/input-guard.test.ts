import { describe, expect, it } from 'vitest';
import { isBlockedInputType, normalizeTransferText } from '../src/input-guard';

describe('isBlockedInputType', () => {
  it.each(['insertFromPaste', 'insertFromPasteAsQuotation', 'insertFromYank'])('always blocks %s', (type) => {
    expect(isBlockedInputType(type, { internalDrag: true })).toBe(true);
    expect(isBlockedInputType(type, { internalDrag: false })).toBe(true);
  });

  it('blocks drops unless the drag started inside the editor', () => {
    expect(isBlockedInputType('insertFromDrop', { internalDrag: false })).toBe(true);
    expect(isBlockedInputType('insertFromDrop', { internalDrag: true })).toBe(false);
  });

  it.each([
    'insertText', 'insertCompositionText', 'insertFromComposition', 'insertTranscription', 'insertParagraph', 'insertLineBreak',
    'deleteContentBackward', 'deleteContentForward', 'deleteByCut', 'historyUndo', 'historyRedo', 'formatBold',
  ])('lets %s through', (type) => {
    expect(isBlockedInputType(type, { internalDrag: false })).toBe(false);
  });
});

describe('normalizeTransferText', () => {
  it('normalises line endings', () => {
    expect(normalizeTransferText('a\r\nb\rc\nd')).toBe('a\nb\nc\nd');
  });
});

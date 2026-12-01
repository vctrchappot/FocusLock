import { describe, expect, it } from 'vitest';
import {
  classifyBlockedBeforeInput,
  isBlockedInputType,
  isBurstInsertText,
  MAX_SINGLE_INSERT_CHARS,
  normalizeTransferText,
} from '../src/input-guard';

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

describe('isBurstInsertText', () => {
  it('allows normal single characters, grapheme clusters, and short words', () => {
    expect(isBurstInsertText('')).toBe(false);
    expect(isBurstInsertText('a')).toBe(false);
    expect(isBurstInsertText('ä')).toBe(false);
    expect(isBurstInsertText('e\u0301')).toBe(false);
    expect(isBurstInsertText('Industrialisierung')).toBe(false);
    expect(isBurstInsertText('Hallo-Welt')).toBe(false);
    expect(isBurstInsertText('eins zwei drei')).toBe(false);
  });

  it('blocks text exceeding the word threshold', () => {
    expect(isBurstInsertText('eins zwei drei vier')).toBe(true);
    expect(isBurstInsertText('Die Industrialisierung begann in England.')).toBe(true);
  });

  it('blocks single-word strings exceeding the character threshold', () => {
    expect(isBurstInsertText('a'.repeat(MAX_SINGLE_INSERT_CHARS))).toBe(false);
    expect(isBurstInsertText('a'.repeat(MAX_SINGLE_INSERT_CHARS + 1))).toBe(true);
  });

  it('blocks multi-character text containing line breaks', () => {
    expect(isBurstInsertText('\n')).toBe(false);
    expect(isBurstInsertText('a\nb')).toBe(true);
    expect(isBurstInsertText('Zeile 1\r\nZeile 2')).toBe(true);
  });
});

describe('classifyBlockedBeforeInput', () => {
  it('classifies paste, yank, drop, and burst insertText accurately', () => {
    expect(classifyBlockedBeforeInput({ inputType: 'insertFromPaste', data: 'x' }, { internalDrag: false })).toBe('paste');
    expect(classifyBlockedBeforeInput({ inputType: 'insertFromDrop', data: 'x' }, { internalDrag: false })).toBe('drop');
    expect(classifyBlockedBeforeInput({ inputType: 'insertFromDrop', data: 'x' }, { internalDrag: true })).toBeNull();
    expect(classifyBlockedBeforeInput({ inputType: 'insertText', data: 'a' }, { internalDrag: false })).toBeNull();
    expect(
      classifyBlockedBeforeInput({ inputType: 'insertText', data: 'Dies ist ein eingefügter Satz aus einem Text-Expander.' }, { internalDrag: false }),
    ).toBe('burst');
  });

  it('inspects dataTransfer when insertText omits data', () => {
    expect(
      classifyBlockedBeforeInput(
        { inputType: 'insertText', data: null, dataTransfer: { getData: () => 'eins zwei drei vier' } },
        { internalDrag: false },
      ),
    ).toBe('burst');
  });

  it('does not block IME composition or dictation events', () => {
    const long = 'Dies ist eine längere Eingabe aus einer IME-Komposition oder Diktierfunktion.';
    expect(classifyBlockedBeforeInput({ inputType: 'insertText', data: long, isComposing: true }, { internalDrag: false })).toBeNull();
    expect(classifyBlockedBeforeInput({ inputType: 'insertCompositionText', data: long }, { internalDrag: false })).toBeNull();
    expect(classifyBlockedBeforeInput({ inputType: 'insertFromComposition', data: long }, { internalDrag: false })).toBeNull();
    expect(classifyBlockedBeforeInput({ inputType: 'insertTranscription', data: long }, { internalDrag: false })).toBeNull();
  });
});

describe('normalizeTransferText', () => {
  it('normalises line endings', () => {
    expect(normalizeTransferText('a\r\nb\rc\nd')).toBe('a\nb\nc\nd');
  });
});

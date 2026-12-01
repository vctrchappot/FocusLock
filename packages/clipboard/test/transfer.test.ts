import { describe, expect, it } from 'vitest';
import { PolicySchema, type ClipboardPolicy } from '@focuslock/policy-schema';
import { EMPTY_LEDGER, evaluateCopy, evaluatePaste, type ClipboardLedger, type VirtualClip } from '../src';

function clipboard(input: unknown): ClipboardPolicy {
  return PolicySchema.parse({ defaultAction: 'deny', clipboard: input }).clipboard;
}

const singleWord = clipboard({ sourceToEditor: { mode: 'word-limit', maxWords: 1 }, sessionBudget: { words: 3 } });
const source = (text: string): VirtualClip => ({ origin: 'source', text });
const editor = (text: string): VirtualClip => ({ origin: 'editor', text });

describe('defaults', () => {
  it('denies source-to-editor transfers by default', () => {
    expect(evaluateCopy(clipboard({}), 'source', 'Wort')).toMatchObject({ allowed: false, reason: 'disabled' });
  });

  it('allows editor-to-editor by default', () => {
    expect(evaluateCopy(clipboard({}), 'editor', 'Mein eigener Text, beliebig lang.').allowed).toBe(true);
  });
});

describe('single-word limit', () => {
  it.each([
    ['Industrialisierung', true],
    ['  Industrialisierung \n', true],
    ['Industrialisierung,', true],
    ['„Industrialisierung“', true],
    ['Industrielle Revolution', false],
    ['a,b', false],
    ['eins⁠zwei', false],
    ['eins​zwei', false],
    ['Hallo-Welt', false],
    ['eins\nzwei', false],
  ])('%j -> allowed=%s', (text, allowed) => {
    expect(evaluateCopy(singleWord, 'source', text).allowed).toBe(allowed);
  });

  it('reports the limit and the observed count', () => {
    expect(evaluateCopy(singleWord, 'source', 'zwei Wörter')).toMatchObject({ allowed: false, reason: 'word-limit-exceeded', limit: 1, words: 2 });
  });

  it('rejects empty and whitespace-only selections', () => {
    expect(evaluateCopy(singleWord, 'source', '')).toMatchObject({ allowed: false, reason: 'empty' });
    expect(evaluateCopy(singleWord, 'source', ' \n\t ')).toMatchObject({ allowed: false, reason: 'empty' });
  });

  it('does not let zero-word runs of symbols smuggle large payloads through', () => {
    expect(evaluateCopy(singleWord, 'source', '!'.repeat(101))).toMatchObject({ allowed: false, reason: 'text-too-long' });
    expect(evaluateCopy(singleWord, 'source', 'a' + '.'.repeat(500)).allowed).toBe(false);
  });

  it('allows long but legitimate single words', () => {
    expect(evaluateCopy(singleWord, 'source', 'Donaudampfschifffahrtsgesellschaftskapitän').allowed).toBe(true);
  });

  it('returns trimmed text', () => {
    expect(evaluateCopy(singleWord, 'source', '  Wort \n').text).toBe('Wort');
  });
});

describe('word and character limits', () => {
  it('enforces maxWords', () => {
    const limit = clipboard({ sourceToEditor: { mode: 'word-limit', maxWords: 3 } });
    expect(evaluateCopy(limit, 'source', 'eins zwei drei').allowed).toBe(true);
    expect(evaluateCopy(limit, 'source', 'eins zwei drei vier').allowed).toBe(false);
  });

  it('enforces maxCharacters (trimmed)', () => {
    const limit = clipboard({ sourceToEditor: { mode: 'character-limit', maxCharacters: 10 } });
    expect(evaluateCopy(limit, 'source', '  0123456789  ').allowed).toBe(true);
    expect(evaluateCopy(limit, 'source', '01234567890')).toMatchObject({ allowed: false, reason: 'character-limit-exceeded', limit: 10 });
  });

  it('unrestricted allows everything up to the hard cap', () => {
    const open = clipboard({ sourceToEditor: { mode: 'unrestricted' } });
    expect(evaluateCopy(open, 'source', 'viele '.repeat(1000)).allowed).toBe(true);
    expect(evaluateCopy(open, 'source', 'x'.repeat(1_000_001))).toMatchObject({ allowed: false, reason: 'text-too-long' });
  });

  it('disabled rejects even a single character', () => {
    const off = clipboard({ sourceToEditor: { mode: 'disabled' } });
    expect(evaluateCopy(off, 'source', 'a').allowed).toBe(false);
  });
});

describe('cumulative session budget', () => {
  it('charges the budget on paste, not on copy', () => {
    const copy = evaluateCopy(singleWord, 'source', 'Wort', EMPTY_LEDGER);
    expect(copy.budgetRemaining).toBe(2);
    expect(EMPTY_LEDGER.wordsTransferred).toBe(0);
  });

  it('allows exactly `budget` single-word pastes and then denies', () => {
    let ledger: ClipboardLedger = EMPTY_LEDGER;
    for (let i = 1; i <= 3; i += 1) {
      const result = evaluatePaste(singleWord, source('Wort'), ledger);
      expect(result.decision.allowed, `paste ${i}`).toBe(true);
      expect(result.decision.budgetRemaining).toBe(3 - i);
      ledger = result.ledger;
    }
    const fourth = evaluatePaste(singleWord, source('Wort'), ledger);
    expect(fourth.decision).toMatchObject({ allowed: false, reason: 'budget-exhausted', budgetRemaining: 0 });
    expect(fourth.ledger).toBe(ledger);
  });

  it('a denied paste does not charge the budget', () => {
    const result = evaluatePaste(singleWord, source('zwei Wörter'), EMPTY_LEDGER);
    expect(result.decision.allowed).toBe(false);
    expect(result.ledger.wordsTransferred).toBe(0);
  });

  it('denies a transfer that would exceed the remaining budget even if the per-transfer limit allows it', () => {
    const policy = clipboard({ sourceToEditor: { mode: 'word-limit', maxWords: 5 }, sessionBudget: { words: 6 } });
    const first = evaluatePaste(policy, source('eins zwei drei vier'), EMPTY_LEDGER);
    expect(first.decision.allowed).toBe(true);
    const second = evaluatePaste(policy, source('eins zwei drei'), first.ledger);
    expect(second.decision).toMatchObject({ allowed: false, reason: 'budget-exhausted', budgetRemaining: 2 });
  });

  it('pasting the same word twice charges twice', () => {
    const one = evaluatePaste(singleWord, source('Wort'), EMPTY_LEDGER);
    const two = evaluatePaste(singleWord, source('Wort'), one.ledger);
    expect(two.ledger.wordsTransferred).toBe(2);
  });

  it('does not charge editor-to-editor transfers', () => {
    const result = evaluatePaste(singleWord, editor('viele eigene Wörter in einem Satz'), EMPTY_LEDGER);
    expect(result.decision.allowed).toBe(true);
    expect(result.ledger).toBe(EMPTY_LEDGER); // same object: nothing to persist
    expect(result.decision.budgetRemaining).toBeUndefined();
  });

  it('an exhausted ledger from a previous run still blocks (budget survives restarts when persisted)', () => {
    const result = evaluatePaste(singleWord, source('Wort'), { wordsTransferred: 3 });
    expect(result.decision.reason).toBe('budget-exhausted');
  });

  it('works without a budget: unlimited single-word transfers', () => {
    const noBudget = clipboard({ sourceToEditor: { mode: 'word-limit', maxWords: 1 } });
    let ledger: ClipboardLedger = EMPTY_LEDGER;
    for (let i = 0; i < 200; i += 1) ledger = evaluatePaste(noBudget, source('Wort'), ledger).ledger;
    expect(ledger.wordsTransferred).toBe(200);
    expect(evaluatePaste(noBudget, source('Wort'), ledger).decision.allowed).toBe(true);
  });
});

describe('directions', () => {
  it('editor-to-editor follows its own rule', () => {
    const policy = clipboard({ editorToEditor: { mode: 'disabled' } });
    expect(evaluatePaste(policy, editor('eigener Text'), EMPTY_LEDGER).decision).toMatchObject({ allowed: false, reason: 'disabled' });
  });

  it('source-to-editor limits do not apply to editor-origin clips', () => {
    expect(evaluatePaste(singleWord, editor('mehrere eigene Wörter'), EMPTY_LEDGER).decision.allowed).toBe(true);
  });
});

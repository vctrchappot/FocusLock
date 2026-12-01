import { describe, expect, it, vi } from 'vitest';
import { PolicySchema } from '@focuslock/policy-schema';
import { EMPTY_LEDGER } from '@focuslock/clipboard';
import { ClipboardService } from '../src/main/clipboard-service';

const policy = PolicySchema.parse({
  defaultAction: 'deny',
  clipboard: { sourceToEditor: { mode: 'word-limit', maxWords: 1 }, sessionBudget: { words: 2 } },
}).clipboard;

const make = (ledger = EMPTY_LEDGER) => {
  const onChange = vi.fn();
  return { service: new ClipboardService(policy, ledger, onChange), onChange };
};

describe('ClipboardService', () => {
  it('starts empty: pasting yields nothing', () => {
    expect(make().service.paste()).toMatchObject({ allowed: false, reason: 'empty-clipboard' });
  });

  it('copy then paste transfers the text and persists the counter', () => {
    const { service, onChange } = make();
    expect(service.copy('source', 'Wort')).toMatchObject({ allowed: true, origin: 'source' });
    expect(service.paste()).toMatchObject({ allowed: true, text: 'Wort', budgetRemaining: 1 });
    expect(onChange).toHaveBeenCalledWith({ wordsTransferred: 1 });
    expect(service.state()).toEqual({ wordsTransferred: 1, budget: 2 });
  });

  it('exhausts the budget and then refuses, without calling onChange again', () => {
    const { service, onChange } = make();
    service.copy('source', 'Wort');
    service.paste();
    service.paste();
    expect(service.paste()).toMatchObject({ allowed: false, reason: 'budget-exhausted' });
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('a refused copy empties the clipboard', () => {
    const { service } = make();
    service.copy('source', 'Wort');
    expect(service.copy('source', 'zu viele Wörter hier').allowed).toBe(false);
    expect(service.paste().reason).toBe('empty-clipboard');
  });

  it('never exposes text on refused pastes', () => {
    const { service } = make({ wordsTransferred: 2 });
    service.copy('source', 'Wort');
    expect(service.paste()).not.toHaveProperty('text');
  });

  it('editor clips are not charged against the budget', () => {
    const { service, onChange } = make();
    service.copy('editor', 'ein beliebig langer eigener Satz');
    expect(service.paste()).toMatchObject({ allowed: true, origin: 'editor' });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('resumes from a persisted ledger', () => {
    const { service } = make({ wordsTransferred: 2 });
    // With the budget already used up in an earlier run, even the copy is refused.
    expect(service.copy('source', 'Wort')).toMatchObject({ allowed: false, reason: 'budget-exhausted', budgetRemaining: 0 });
    expect(service.paste().reason).toBe('empty-clipboard');
  });
});

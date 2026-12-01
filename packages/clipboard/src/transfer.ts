import type { ClipboardPolicy, TransferRule } from '@focuslock/policy-schema';
import { countWords } from './words';

/** Where the text was copied from. Determines which transfer rule applies on paste. */
export type ClipOrigin = 'source' | 'editor';

export interface VirtualClip {
  readonly origin: ClipOrigin;
  /** Plain text only. Rich text, images and files are never transferred in Phase 1. */
  readonly text: string;
}

/** Persistent, content-free accounting. Only counters are stored, never text. */
export interface ClipboardLedger {
  readonly wordsTransferred: number;
}

export const EMPTY_LEDGER: ClipboardLedger = { wordsTransferred: 0 };

/**
 * Safety net for `word-limit`: a single "word" may not be an arbitrarily long run of
 * characters or punctuation that segments into few words.
 */
export const MAX_CHARACTERS_PER_WORD = 100;
/** Hard upper bound for any transfer, protecting memory and IPC. */
export const MAX_TRANSFER_CHARACTERS = 1_000_000;

export type TransferReason =
  | 'allowed'
  | 'disabled'
  | 'empty'
  | 'word-limit-exceeded'
  | 'character-limit-exceeded'
  | 'text-too-long'
  | 'budget-exhausted';

export interface TransferDecision {
  readonly allowed: boolean;
  readonly reason: TransferReason;
  /** Normalised (trimmed) text; only meaningful when `allowed`. */
  readonly text: string;
  readonly words: number;
  /** The limit that was hit, when applicable (words or characters depending on `reason`). */
  readonly limit?: number;
  /** Words still available in the session budget after this transfer, if a budget is configured. */
  readonly budgetRemaining?: number;
}

export function ruleFor(policy: ClipboardPolicy, origin: ClipOrigin): TransferRule {
  return origin === 'source' ? policy.sourceToEditor : policy.editorToEditor;
}

function checkRule(rule: TransferRule, text: string, words: number): TransferDecision {
  const base = { text, words };
  if (text.length === 0) return { allowed: false, reason: 'empty', ...base };
  if (text.length > MAX_TRANSFER_CHARACTERS) return { allowed: false, reason: 'text-too-long', ...base };

  switch (rule.mode) {
    case 'disabled':
      return { allowed: false, reason: 'disabled', ...base };
    case 'unrestricted':
      return { allowed: true, reason: 'allowed', ...base };
    case 'word-limit':
      if (words > rule.maxWords) return { allowed: false, reason: 'word-limit-exceeded', limit: rule.maxWords, ...base };
      if (text.length > rule.maxWords * MAX_CHARACTERS_PER_WORD) {
        return { allowed: false, reason: 'text-too-long', limit: rule.maxWords * MAX_CHARACTERS_PER_WORD, ...base };
      }
      return { allowed: true, reason: 'allowed', ...base };
    case 'character-limit':
      if (text.length > rule.maxCharacters) {
        return { allowed: false, reason: 'character-limit-exceeded', limit: rule.maxCharacters, ...base };
      }
      return { allowed: true, reason: 'allowed', ...base };
  }
}

function applyBudget(
  policy: ClipboardPolicy,
  origin: ClipOrigin,
  decision: TransferDecision,
  ledger: ClipboardLedger,
): TransferDecision {
  // The cumulative budget limits what flows from external sources into the student's own text.
  if (origin !== 'source' || !policy.sessionBudget) return decision;
  const remaining = Math.max(0, policy.sessionBudget.words - ledger.wordsTransferred);
  if (!decision.allowed) return { ...decision, budgetRemaining: remaining };
  if (decision.words > remaining) {
    return { ...decision, allowed: false, reason: 'budget-exhausted', limit: policy.sessionBudget.words, budgetRemaining: remaining };
  }
  return { ...decision, budgetRemaining: remaining - decision.words };
}

/**
 * Evaluated when text is copied or cut. Gives early feedback; the authoritative check is
 * `evaluatePaste`, because only a paste actually moves text into the document.
 * Never charges the budget.
 */
export function evaluateCopy(
  policy: ClipboardPolicy,
  origin: ClipOrigin,
  rawText: string,
  ledger: ClipboardLedger = EMPTY_LEDGER,
): TransferDecision {
  const text = rawText.trim();
  const decision = checkRule(ruleFor(policy, origin), text, countWords(text));
  return applyBudget(policy, origin, decision, ledger);
}

export interface PasteResult {
  readonly decision: TransferDecision;
  /** Ledger after the paste. Unchanged when the paste is denied. */
  readonly ledger: ClipboardLedger;
}

/** Evaluated when a clip is pasted. Charges the cumulative budget on success. */
export function evaluatePaste(policy: ClipboardPolicy, clip: VirtualClip, ledger: ClipboardLedger): PasteResult {
  const decision = evaluateCopy(policy, clip.origin, clip.text, ledger);
  if (!decision.allowed) return { decision, ledger };
  const charged = clip.origin === 'source' ? decision.words : 0;
  // Unchanged counters keep the same object, so callers can detect "nothing to persist" by identity.
  return { decision, ledger: charged === 0 ? ledger : { wordsTransferred: ledger.wordsTransferred + charged } };
}

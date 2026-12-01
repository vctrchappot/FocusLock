import {
  evaluateCopy,
  evaluatePaste,
  type ClipOrigin,
  type ClipboardLedger,
  type VirtualClip,
} from '@focuslock/clipboard';
import type { ClipboardPolicy } from '@focuslock/policy-schema';
import type { ClipboardOutcome, ClipboardState, PasteOutcome } from '../shared/ipc';

/**
 * The workspace's virtual clipboard. It lives only in main-process memory:
 *  - text is never written to the OS clipboard and never read from it,
 *  - the text is never persisted or logged, only the word counters are (via `onLedgerChange`),
 *  - pasting is the only way text moves into a document, and it is evaluated here, not in the UI.
 */
export class ClipboardService {
  private clip: VirtualClip | null = null;

  constructor(
    private readonly policy: ClipboardPolicy,
    private ledger: ClipboardLedger,
    private readonly onLedgerChange: (ledger: ClipboardLedger) => void,
  ) {}

  state(): ClipboardState {
    return { wordsTransferred: this.ledger.wordsTransferred, budget: this.policy.sessionBudget?.words ?? null };
  }

  copy(origin: ClipOrigin, text: string): ClipboardOutcome {
    const decision = evaluateCopy(this.policy, origin, text, this.ledger);
    // A refused copy empties the clipboard so that a later paste cannot surprise the student
    // with an older, unrelated clip.
    this.clip = decision.allowed ? { origin, text: decision.text } : null;
    return {
      origin,
      allowed: decision.allowed,
      reason: decision.reason,
      words: decision.words,
      limit: decision.limit,
      budgetRemaining: decision.budgetRemaining,
    };
  }

  paste(): PasteOutcome {
    if (!this.clip) return { allowed: false, reason: 'empty-clipboard', words: 0 };
    const { decision, ledger } = evaluatePaste(this.policy, this.clip, this.ledger);
    const outcome: ClipboardOutcome = {
      origin: this.clip.origin,
      allowed: decision.allowed,
      reason: decision.reason,
      words: decision.words,
      limit: decision.limit,
      budgetRemaining: decision.budgetRemaining,
    };
    if (!decision.allowed) return outcome;
    if (ledger !== this.ledger) {
      this.ledger = ledger;
      this.onLedgerChange(ledger);
    }
    return { ...outcome, text: decision.text };
  }
}

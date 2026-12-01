/**
 * IPC contract between main, the trusted shell renderer, and the untrusted site preload.
 *
 * Every payload that crosses a process boundary is declared here as a strict Zod schema and
 * validated by the receiving side. Types are derived from the schemas so the contract cannot drift.
 */
import type { ConfigIssue, Workspace } from '@focuslock/policy-schema';
import type { NetworkReason } from '@focuslock/policy-engine';
import type { TransferReason } from '@focuslock/clipboard';
import type { DocumentSavePayload, DocumentSubmitPayload, Research, ResearchUpdatePayload, SetLayoutPayload, SiteNavigatePayload } from './payloads';

export const IPC = {
  // shell renderer -> main (invoke)
  joinSession: 'shell:join-session',
  getHints: 'shell:get-hints',
  getState: 'shell:get-state',
  siteNavigate: 'shell:site-navigate',
  clipboardCopy: 'shell:clipboard-copy',
  clipboardPaste: 'shell:clipboard-paste',
  documentLoad: 'shell:document-load',
  documentSubmit: 'shell:document-submit',
  documentSave: 'shell:document-save',
  researchLoad: 'shell:research-load',
  researchUpdate: 'shell:research-update',
  researchOpen: 'shell:research-open',
  // shell renderer -> main (send)
  setLayout: 'shell:set-layout',
  // main -> shell renderer
  notice: 'shell:notice',
  siteState: 'shell:site-state',
  clipboardState: 'shell:clipboard-state',
  // site preload -> main (send)
  siteCopy: 'site:copy',
  siteInputBlocked: 'site:input-blocked',
} as const;

// ---- main -> shell -------------------------------------------------------------------------

export type ClipboardReason = TransferReason | 'empty-clipboard';

export interface ClipboardOutcome {
  /** Where the clip came from; selects the wording of refusals ("sources" vs. own text). */
  readonly origin?: 'source' | 'editor' | undefined;
  readonly allowed: boolean;
  readonly reason: ClipboardReason;
  readonly words: number;
  readonly limit?: number | undefined;
  readonly budgetRemaining?: number | undefined;
}

export interface PasteOutcome extends ClipboardOutcome {
  /** Present only when `allowed`. */
  readonly text?: string;
}

export interface ClipboardState {
  readonly wordsTransferred: number;
  readonly budget: number | null;
}

export type NoticeBody =
  | { kind: 'navigation-blocked'; panelId: string | null; host: string | null; reason: NetworkReason }
  | { kind: 'resource-blocked'; panelId: string | null; host: string | null; reason: NetworkReason }
  | { kind: 'popup-blocked'; panelId: string | null; host: string | null }
  | { kind: 'permission-denied'; panelId: string | null; permission: string }
  | { kind: 'download-blocked'; panelId: string | null }
  | { kind: 'external-input-blocked'; panelId: string | null; input: 'paste' | 'drop' | 'drag' | 'burst' }
  | { kind: 'clipboard-copy'; origin: 'source' | 'editor'; outcome: ClipboardOutcome }
  | { kind: 'clipboard-paste'; outcome: ClipboardOutcome };

export type Notice = NoticeBody & { readonly id: number; readonly at: number };

export interface SiteState {
  readonly panelId: string;
  /** Host of the currently displayed page, for the panel header. */
  readonly host: string | null;
  readonly title: string;
  readonly canGoBack: boolean;
  readonly canGoForward: boolean;
  readonly loading: boolean;
}

export type JoinFailure = 'unavailable' | 'invalid-code' | 'code_not_found' | 'code_revoked' | 'code_expired' | 'client_limit_reached' | 'invalid-policy';
export type JoinResult = { ok: true; state: ShellState } | { ok: false; reason: JoinFailure };

export type SubmissionResult = 'submitted' | 'already_submitted' | 'submission_closed' | 'invalid_submission' | 'sources_unavailable' | 'unavailable';

export type ResearchUpdateResult =
  | { ok: true; research: Research }
  | { ok: false; reason: 'source-unavailable' | 'source-limit' };

export type HintState =
  | { readonly status: 'locked'; readonly afterMinutes: number }
  | { readonly status: 'available'; readonly afterMinutes: number; readonly title: string; readonly text: string };

export interface HintsSnapshot {
  readonly items: readonly HintState[];
  readonly nextInMs: number | null;
}

export type ShellState =
  | { readonly status: 'join' }
  | {
      readonly status: 'ready';
      readonly platform: string;
      readonly workspace: Omit<Workspace, 'hints'>;
      readonly hasHints: boolean;
      readonly submittedPanels: readonly string[] | null;
      /** Epoch ms when this session started; persisted so restarts do not reset the timer. */
      readonly startedAt: number;
      readonly clipboard: ClipboardState;
      /** Current state of every website panel (events fired before the shell subscribed are not replayed). */
      readonly sites: readonly SiteState[];
      /** SHA-256 of the configuration file as loaded, shown to the student for transparency. */
      readonly configSha256: string;
    }
  | { readonly status: 'error'; readonly platform: string; readonly source: string; readonly issues: readonly ConfigIssue[]; readonly clientConfigInvalid: boolean };

/** The API the shell preload exposes as `window.focuslock`. */
export interface ShellApi {
  joinSession(code: string): Promise<JoinResult>;
  getHints(): Promise<HintsSnapshot>;
  getState(): Promise<ShellState>;
  setLayout(payload: SetLayoutPayload): void;
  navigateSite(payload: SiteNavigatePayload): Promise<void>;
  copyFromEditor(text: string): Promise<ClipboardOutcome>;
  pasteIntoEditor(): Promise<PasteOutcome>;
  loadDocument(panelId: string): Promise<{ content: Record<string, unknown> | null }>;
  submitDocument(payload: DocumentSubmitPayload): Promise<SubmissionResult>;
  saveDocument(payload: DocumentSavePayload): Promise<void>;
  loadResearch(): Promise<Research>;
  updateResearch(payload: ResearchUpdatePayload): Promise<ResearchUpdateResult>;
  openResearchSource(id: string): Promise<boolean>;
  onNotice(listener: (notice: Notice) => void): () => void;
  onSiteState(listener: (state: SiteState) => void): () => void;
  onClipboardState(listener: (state: ClipboardState) => void): () => void;
}

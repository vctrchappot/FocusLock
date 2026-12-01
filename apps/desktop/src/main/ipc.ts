import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import type { ConfigIssue } from '@focuslock/policy-schema';
import type { z } from 'zod';
import { IPC, type HintsSnapshot, type JoinFailure, type JoinResult, type ShellState, type SubmissionResult } from '../shared/ipc';
import {
  ClipboardCopyPayload,
  JoinSessionPayload,
  GetHintsPayload,
  DocumentLoadPayload,
  DocumentSavePayload,
  DocumentSubmitPayload,
  MAX_SUBMISSION_BYTES,
  ResearchOpenPayload,
  ResearchUpdatePayload,
  SetLayoutPayload,
  SiteCopyPayload,
  SiteInputBlockedPayload,
  SiteNavigatePayload,
} from '../shared/payloads';
import { hintsSnapshot } from './hints';
import { authorizeSender, type SenderRegistry, type SenderRole } from './ipc-guard';
import type { AssignmentSession } from './session-code';
import type { WorkspaceRuntime } from './runtime';
import { formatSubmission } from './submission';

export interface IpcContext {
  readonly registry: { shellWebContentsId: number | null; readonly shellOrigin: string };
  runtime: WorkspaceRuntime | null;
  assignment: AssignmentSession | null;
  hasHints: boolean | null;
  fetchHints: (() => Promise<HintsSnapshot>) | null;
  readonly platform: string;
  readonly join?: (code: string) => Promise<JoinFailure | null>;
  configSha256: string | null;
  readonly configSource: string;
  readonly clientConfigInvalid: boolean;
  readonly configIssues: readonly ConfigIssue[];
}

type AnyEvent = IpcMainEvent | IpcMainInvokeEvent;

function authorize(ctx: IpcContext, event: AnyEvent, role: SenderRole) {
  const frame = event.senderFrame;
  const registry: SenderRegistry = {
    shellWebContentsId: ctx.registry.shellWebContentsId,
    shellOrigin: ctx.registry.shellOrigin,
    sites: ctx.runtime?.siteIds ?? new Map(),
  };
  return authorizeSender(
    { webContentsId: event.sender.id, isTopFrame: frame !== null && frame.parent === null, frameUrl: frame?.url ?? '' },
    registry,
    role,
  );
}

/**
 * Registers the complete IPC surface. Each channel validates (1) the sender and (2) the payload
 * before doing anything. Invalid messages from `send` channels are dropped silently, invalid
 * invocations are rejected without leaking details.
 */
export function registerIpc(ctx: IpcContext): void {
  const invoke = <S extends z.ZodType>(channel: string, schema: S | null, run: (payload: z.infer<S>, runtime: WorkspaceRuntime | null) => unknown): void => {
    ipcMain.handle(channel, (event, raw: unknown) => {
      if (!authorize(ctx, event, 'shell').ok) throw new Error('Unauthorized');
      const parsed = schema ? schema.safeParse(raw) : { success: true as const, data: undefined };
      if (!parsed.success) throw new Error('Invalid payload');
      return run(parsed.data as z.infer<S>, ctx.runtime);
    });
  };

  const needRuntime = (runtime: WorkspaceRuntime | null): WorkspaceRuntime => {
    if (!runtime) throw new Error('No active workspace');
    return runtime;
  };

  const getState = (runtime: WorkspaceRuntime | null): ShellState => {
    if (!runtime && ctx.join) return { status: 'join' };
    if (!runtime || ctx.configSha256 === null) {
      return { status: 'error', platform: ctx.platform, source: ctx.configSource, issues: ctx.configIssues, clientConfigInvalid: ctx.clientConfigInvalid };
    }
    const { hints, ...workspace } = runtime.workspace;
    return {
      status: 'ready',
      platform: ctx.platform,
      workspace,
      hasHints: ctx.hasHints ?? Boolean(hints?.length),
      submittedPanels: ctx.assignment ? [...ctx.assignment.submittedPanels] : null,
      startedAt: runtime.startedAt,
      clipboard: runtime.clipboard.state(),
      sites: runtime.siteStates(),
      configSha256: ctx.configSha256,
    };
  };
  invoke(IPC.getHints, GetHintsPayload, async (_payload, runtime) => {
    const active = needRuntime(runtime);
    if (ctx.fetchHints) return await ctx.fetchHints();
    return hintsSnapshot(active.workspace.hints ?? [], active.startedAt, Date.now());
  });
  invoke(IPC.getState, null, (_payload, runtime) => getState(runtime));
  invoke(IPC.joinSession, JoinSessionPayload, async ({ code }): Promise<JoinResult> => {
    if (!ctx.join || ctx.runtime) return { ok: false, reason: 'unavailable' };
    const reason = await ctx.join(code);
    return reason ? { ok: false, reason } : { ok: true, state: getState(ctx.runtime) };
  });
  invoke(IPC.siteNavigate, SiteNavigatePayload, (payload, runtime) => needRuntime(runtime).navigate(payload));
  invoke(IPC.clipboardCopy, ClipboardCopyPayload, (payload, runtime) => needRuntime(runtime).copyFromEditor(payload.text));
  invoke(IPC.clipboardPaste, null, (_payload, runtime) => needRuntime(runtime).paste());
  invoke(IPC.documentLoad, DocumentLoadPayload, (payload, runtime) => ({ content: needRuntime(runtime).loadDocument(payload.panelId) }));
  invoke(IPC.documentSubmit, DocumentSubmitPayload, async ({ panelId, studentName, text, sourceIds = [] }, runtime): Promise<SubmissionResult> => {
    const assignment = ctx.assignment;
    if (!assignment || !runtime || !runtime.workspace.panels.some((panel) => panel.type === 'document' && panel.id === panelId)) return 'unavailable';
    if (assignment.submittedPanels.has(panelId)) return 'already_submitted';
    const body = sourceIds.length ? formatSubmission(text, sourceIds, runtime.loadResearch().sources) : text;
    if (body === null) return 'sources_unavailable';
    if (Buffer.byteLength(body, 'utf8') > MAX_SUBMISSION_BYTES) return 'invalid_submission';
    const result = await assignment.submit(panelId, studentName, body);
    if (result === 'submitted' || result === 'already_submitted') assignment.submittedPanels.add(panelId);
    return result;
  });
  invoke(IPC.researchLoad, null, (_payload, runtime) => needRuntime(runtime).loadResearch());
  invoke(IPC.researchUpdate, ResearchUpdatePayload, (payload, runtime) => needRuntime(runtime).updateResearch(payload));
  invoke(IPC.researchOpen, ResearchOpenPayload, ({ id }, runtime) => needRuntime(runtime).openResearchSource(id));
  invoke(IPC.documentSave, DocumentSavePayload, (payload, runtime) => {
    needRuntime(runtime).saveDocument(payload.panelId, payload.content);
  });

  ipcMain.on(IPC.setLayout, (event, raw: unknown) => {
    if (!authorize(ctx, event, 'shell').ok) return;
    const parsed = SetLayoutPayload.safeParse(raw);
    if (parsed.success) ctx.runtime?.applyLayout(parsed.data);
  });

  ipcMain.on(IPC.siteCopy, (event, raw: unknown) => {
    const auth = authorize(ctx, event, 'site');
    if (!auth.ok || auth.role !== 'site') return;
    const parsed = SiteCopyPayload.safeParse(raw);
    if (parsed.success) ctx.runtime?.copyFromSite(parsed.data.text);
  });

  ipcMain.on(IPC.siteInputBlocked, (event, raw: unknown) => {
    const auth = authorize(ctx, event, 'site');
    if (!auth.ok || auth.role !== 'site') return;
    const parsed = SiteInputBlockedPayload.safeParse(raw);
    if (parsed.success) ctx.runtime?.inputBlocked(auth.panelId, parsed.data.input);
  });
}

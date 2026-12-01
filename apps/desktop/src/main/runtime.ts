import { randomUUID } from 'node:crypto';
import { WebContentsView, session, type BrowserWindow } from 'electron';
import { evaluateBrowserAction, evaluateRequest, type CompiledPolicy } from '@focuslock/policy-engine';
import type { Workspace, WebsitePanel } from '@focuslock/policy-schema';
import { IPC, type ClipboardOutcome, type PasteOutcome, type ResearchUpdateResult, type SiteState } from '../shared/ipc';
import { MAX_RESEARCH_SOURCES, MAX_SOURCE_TITLE_LENGTH, MAX_SOURCE_URL_LENGTH, type Research, type ResearchUpdatePayload, type SetLayoutPayload, type SiteNavigatePayload } from '../shared/payloads';
import { ClipboardService } from './clipboard-service';
import { installBrowserGuards, installNavigationGuards, lockZoom, installPermissionGuards, installRequestFilter } from './enforcement';
import type { NoticeBus } from './notices';
import type { SessionStore } from './storage/session-store';

function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname || null;
  } catch {
    return null;
  }
}

interface SiteView {
  readonly panel: WebsitePanel;
  readonly view: WebContentsView;
}

export interface RuntimeDeps {
  readonly workspace: Workspace;
  readonly policy: CompiledPolicy;
  readonly store: SessionStore;
  readonly notices: NoticeBus;
  readonly sitePreloadPath: string;
}

/**
 * Owns everything that exists while a valid workspace is running: one isolated site view per
 * website panel, the virtual clipboard and persistence. Created only after the configuration
 * passed validation.
 */
export class WorkspaceRuntime {
  readonly startedAt: number;
  readonly clipboard: ClipboardService;
  /** webContents id -> panel id, consulted by IPC sender validation. */
  readonly siteIds = new Map<number, string>();
  private readonly sites = new Map<string, SiteView>();
  private window: BrowserWindow | null = null;

  constructor(private readonly deps: RuntimeDeps) {
    const record = deps.store.loadSession();
    this.startedAt = record.startedAt;
    this.clipboard = new ClipboardService(deps.workspace.policy.clipboard, record.ledger, (ledger) => {
      deps.store.saveSession({ startedAt: this.startedAt, ledger });
      this.window?.webContents.send(IPC.clipboardState, this.clipboard.state());
    });
  }

  get workspace(): Workspace {
    return this.deps.workspace;
  }

  loadDocument(panelId: string): Record<string, unknown> | null {
    this.requireDocumentPanel(panelId);
    return this.deps.store.loadDocument(panelId);
  }

  saveDocument(panelId: string, content: Record<string, unknown>): void {
    this.requireDocumentPanel(panelId);
    this.deps.store.saveDocument(panelId, content);
  }

  private requireDocumentPanel(panelId: string): void {
    const panel = this.deps.workspace.panels.find((candidate) => candidate.id === panelId);
    if (panel?.type !== 'document') throw new Error('Unknown document panel.');
  }

  attach(window: BrowserWindow): void {
    this.window = window;
    const { workspace } = this.deps;
    for (const panel of workspace.panels) {
      if (panel.type !== 'website') continue;
      const site = this.createSite(panel);
      this.sites.set(panel.id, site);
      window.contentView.addChildView(site.view);
      site.view.setVisible(false); // shown once the shell reports where the panel's slot is
      void site.view.webContents.loadURL(panel.url);
    }
  }

  private createSite(panel: WebsitePanel): SiteView {
    const { workspace, policy, notices } = this.deps;
    const report = (body: Parameters<NoticeBus['emit']>[0]): void => notices.emit(body);

    // Own in-memory partition per panel and per launch: no shared cookies, cache or storage,
    // and a separate request filter instance.
    const ses = session.fromPartition(`focuslock:${randomUUID()}:${panel.id}`);
    installRequestFilter(ses, policy, panel.id, report);
    installPermissionGuards(ses, workspace.policy.browser, panel.id, report);

    const view = new WebContentsView({
      webPreferences: {
        session: ses,
        preload: this.deps.sitePreloadPath,
        // Untrusted content: no Node, isolated world, Chromium sandbox.
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        nodeIntegrationInSubFrames: false,
        webviewTag: false,
        webSecurity: true,
        allowRunningInsecureContent: false,
        safeDialogs: true,
        disableDialogs: true,
        navigateOnDragDrop: false,
        spellcheck: false,
        autoplayPolicy: 'document-user-activation-required',
        devTools: evaluateBrowserAction(workspace.policy.browser, 'devtools').allowed,
      },
    });
    const { webContents } = view;
    this.siteIds.set(webContents.id, panel.id);
    lockZoom(webContents);

    installNavigationGuards(webContents, policy, panel.id, report);
    installBrowserGuards(webContents, ses, workspace.policy.browser, panel.id, report);

    const publish = (): void => this.publishSiteState(panel.id);
    webContents.on('did-start-loading', publish);
    webContents.on('did-stop-loading', publish);
    webContents.on('did-navigate', publish);
    webContents.on('did-navigate-in-page', publish);
    webContents.on('page-title-updated', publish);
    webContents.on('destroyed', () => this.siteIds.delete(webContents.id));
    return { panel, view };
  }

  /** Snapshot for a shell that subscribes after the first page has already loaded. */
  siteStates(): SiteState[] {
    return [...this.sites.keys()].flatMap((panelId) => {
      const state = this.siteState(panelId);
      return state ? [state] : [];
    });
  }

  private publishSiteState(panelId: string): void {
    const state = this.siteState(panelId);
    if (state) this.window?.webContents.send(IPC.siteState, state);
  }

  private siteState(panelId: string): SiteState | null {
    const site = this.sites.get(panelId);
    if (!site || site.view.webContents.isDestroyed()) return null;
    const { webContents } = site.view;
    const host = hostnameOf(webContents.getURL());
    return {
      panelId,
      host,
      title: webContents.getTitle(),
      canGoBack: webContents.navigationHistory.canGoBack(),
      canGoForward: webContents.navigationHistory.canGoForward(),
      loading: webContents.isLoading(),
    };
  }

  /** Positions native site views over the slots the shell reports. Out-of-range input is clamped. */
  applyLayout(payload: SetLayoutPayload): void {
    const window = this.window;
    if (!window) return;
    const content = window.getContentBounds();
    for (const [panelId, site] of this.sites) {
      const rect = payload.bounds[panelId];
      if (payload.suspended || !rect || rect.width < 1 || rect.height < 1) {
        site.view.setVisible(false);
        continue;
      }
      const x = Math.min(rect.x, content.width);
      const y = Math.min(rect.y, content.height);
      site.view.setBounds({
        x,
        y,
        width: Math.max(0, Math.min(rect.width, content.width - x)),
        height: Math.max(0, Math.min(rect.height, content.height - y)),
      });
      site.view.setVisible(true);
    }
  }

  navigate({ panelId, action }: SiteNavigatePayload): void {
    const site = this.sites.get(panelId);
    if (!site) return;
    const { webContents } = site.view;
    const history = webContents.navigationHistory;
    // Back/forward/reload/home go through the same request filter as any other navigation.
    if (action === 'back' && history.canGoBack()) history.goBack();
    else if (action === 'forward' && history.canGoForward()) history.goForward();
    else if (action === 'reload') webContents.reload();
    else if (action === 'home') void webContents.loadURL(site.panel.url);
  }

  loadResearch(): Research {
    return this.deps.store.loadResearch();
  }

  updateResearch(update: ResearchUpdatePayload): ResearchUpdateResult {
    const research = this.loadResearch();
    switch (update.action) {
      case 'save-note':
        research.note = update.note;
        break;
      case 'remove-source':
        research.sources = research.sources.filter((source) => source.id !== update.id);
        break;
      case 'add-source': {
        const contents = this.sites.get(update.panelId)?.view.webContents;
        if (!contents || contents.isDestroyed() || contents.isLoadingMainFrame()) {
          return { ok: false, reason: 'source-unavailable' };
        }
        const url = contents.getURL();
        if (url.length > MAX_SOURCE_URL_LENGTH || !this.canOpenSource(url)) {
          return { ok: false, reason: 'source-unavailable' };
        }
        if (research.sources.some((source) => source.panelId === update.panelId && source.url === url)) {
          return { ok: true, research };
        }
        if (research.sources.length >= MAX_RESEARCH_SOURCES) return { ok: false, reason: 'source-limit' };
        const title = contents.getTitle().trim() || url;
        research.sources.push({ id: randomUUID(), panelId: update.panelId, url, title: title.slice(0, MAX_SOURCE_TITLE_LENGTH) });
        break;
      }
    }
    this.deps.store.saveResearch(research);
    return { ok: true, research };
  }

  openResearchSource(id: string): boolean {
    const source = this.loadResearch().sources.find((entry) => entry.id === id);
    if (!source || !this.canOpenSource(source.url)) return false;
    const contents = this.sites.get(source.panelId)?.view.webContents;
    if (!contents || contents.isDestroyed()) return false;
    // The site partition still checks this request and every redirect.
    void contents.loadURL(source.url).catch(() => undefined);
    return true;
  }

  private canOpenSource(url: string): boolean {
    return evaluateRequest(this.deps.policy, { url, method: 'GET', resourceType: 'mainFrame' }).allowed;
  }

  copyFromSite(text: string): void {
    const outcome = this.clipboard.copy('source', text);
    this.deps.notices.emit({ kind: 'clipboard-copy', origin: 'source', outcome });
  }

  copyFromEditor(text: string): ClipboardOutcome {
    const outcome = this.clipboard.copy('editor', text);
    this.deps.notices.emit({ kind: 'clipboard-copy', origin: 'editor', outcome });
    return outcome;
  }

  paste(): PasteOutcome {
    const outcome = this.clipboard.paste();
    const { text: _text, ...withoutText } = outcome;
    this.deps.notices.emit({ kind: 'clipboard-paste', outcome: withoutText });
    return outcome;
  }

  inputBlocked(panelId: string, input: 'paste' | 'drop' | 'drag'): void {
    this.deps.notices.emit({ kind: 'external-input-blocked', panelId, input });
  }

  dispose(): void {
    for (const { view } of this.sites.values()) {
      if (!view.webContents.isDestroyed()) view.webContents.close();
    }
    this.sites.clear();
  }
}

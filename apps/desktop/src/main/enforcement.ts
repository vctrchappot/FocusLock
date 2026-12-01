/**
 * Electron-bound enforcement. This file only *applies* decisions; every decision itself comes from
 * the pure policy engine. Layers, from authoritative to defense-in-depth:
 *
 *  1. `session.webRequest.onBeforeRequest`: sees every request of the partition, including every
 *     redirect hop, subresources, workers, WebSockets and history navigations. Authoritative.
 *  2. `will-navigate` / `will-frame-navigate` / `will-redirect`: cancel navigations early, so the
 *     student stays on the current page instead of seeing a browser error page.
 *  3. Window-open, download, permission, device and display-capture handlers.
 */
import type { Session, WebContents } from 'electron';
import {
  evaluateBrowserAction,
  evaluatePermission,
  evaluateRedirect,
  evaluateRequest,
  type CompiledPolicy,
  type NetworkDecision,
} from '@focuslock/policy-engine';
import type { BrowserPolicy } from '@focuslock/policy-schema';
import type { NoticeBody } from '../shared/ipc';

export type Report = (body: NoticeBody) => void;

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname || null;
  } catch {
    return null;
  }
}

function reportNetwork(report: Report, panelId: string, decision: NetworkDecision, kind: 'navigation' | 'resource'): void {
  report({
    kind: kind === 'navigation' ? 'navigation-blocked' : 'resource-blocked',
    panelId,
    host: decision.host,
    reason: decision.reason,
  });
}

/** Layer 1. */
export function installRequestFilter(ses: Session, policy: CompiledPolicy, panelId: string, report: Report): void {
  ses.webRequest.onBeforeRequest((details, callback) => {
    try {
      const decision = evaluateRequest(policy, {
        url: details.url,
        method: details.method,
        resourceType: details.resourceType,
        hasFileUpload: hasFileUpload(details.uploadData),
      });
      if (!decision.allowed) reportNetwork(report, panelId, decision, decision.kind);
      callback({ cancel: !decision.allowed });
    } catch (error) {
      // Fail closed: an unexpected error must never leave a request hanging or let it through.
      console.error('request filter failed, request cancelled', error);
      callback({ cancel: true });
    }
  });
}

/**
 * Electron's typings declare `uploadData` as always present, but it is `undefined` for requests
 * without a body (e.g. GET). The parameter type is therefore widened on purpose.
 */
function hasFileUpload(uploadData: readonly { file?: string; blobUUID?: string }[] | undefined): boolean {
  return uploadData?.some((part) => part.file !== undefined || part.blobUUID !== undefined) ?? false;
}

/** Layer 2. Same-document navigations (hash, pushState) load nothing new and are not evaluated. */
export function installNavigationGuards(contents: WebContents, policy: CompiledPolicy, panelId: string, report: Report): void {
  const guard = (
    event: { preventDefault(): void },
    details: { url: string; isMainFrame: boolean; isSameDocument: boolean },
  ): void => {
    if (details.isSameDocument) return;
    const decision = evaluateRequest(policy, {
      url: details.url,
      method: 'GET',
      resourceType: details.isMainFrame ? 'mainFrame' : 'subFrame',
    });
    if (decision.allowed) return;
    event.preventDefault();
    reportNetwork(report, panelId, decision, decision.kind);
  };

  contents.on('will-navigate', (event) => guard(event, event));
  contents.on('will-frame-navigate', (event) => guard(event, event));
  contents.on('will-redirect', (event) => {
    if (event.isSameDocument) return;
    // The redirect target is checked as a fresh request of the same kind as the navigation.
    const decision = evaluateRedirect(
      policy,
      { url: contents.getURL() || event.url, method: 'GET', resourceType: event.isMainFrame ? 'mainFrame' : 'subFrame' },
      event.url,
    );
    if (decision.allowed) return;
    event.preventDefault();
    reportNetwork(report, panelId, decision, decision.kind);
  });
}

/** Layer 3: pop-ups, new tabs/windows, downloads, devtools. */
export function installBrowserGuards(contents: WebContents, ses: Session, browser: BrowserPolicy, panelId: string, report: Report): void {
  contents.setWindowOpenHandler(({ url }) => {
    report({ kind: 'popup-blocked', panelId, host: hostOf(url) });
    return { action: 'deny' };
  });

  contents.on('will-attach-webview', (event) => event.preventDefault());

  if (!evaluateBrowserAction(browser, 'devtools').allowed) {
    contents.on('devtools-opened', () => contents.closeDevTools());
  }

  ses.on('will-download', (event) => {
    event.preventDefault();
    report({ kind: 'download-blocked', panelId });
  });
}

/** Permission requests, permission checks, device pickers and screen capture: default deny. */
export function installPermissionGuards(ses: Session, browser: BrowserPolicy, panelId: string | null, report: Report): void {
  ses.setPermissionRequestHandler((_contents, permission, callback) => {
    const decision = evaluatePermission(browser, permission);
    if (!decision.allowed) report({ kind: 'permission-denied', panelId, permission });
    callback(decision.allowed);
  });
  ses.setPermissionCheckHandler((_contents, permission) => evaluatePermission(browser, permission).allowed);
  ses.setDevicePermissionHandler(() => false);
  ses.setDisplayMediaRequestHandler((_request, callback) => callback(null));
  ses.setSpellCheckerEnabled(false);
}

/** Baseline for contents that must never gain any capability (the trusted shell). */
export function lockDownShellContents(contents: WebContents, ses: Session): void {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-attach-webview', (event) => event.preventDefault());
  contents.on('will-navigate', (event) => event.preventDefault());
  contents.on('will-redirect', (event) => event.preventDefault());
  ses.on('will-download', (event) => event.preventDefault());
  ses.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  ses.setDevicePermissionHandler(() => false);
  ses.setDisplayMediaRequestHandler((_request, callback) => callback(null));
  ses.setSpellCheckerEnabled(false);
}

/**
 * Pins the page zoom. The native site views are positioned from CSS-pixel measurements, so a
 * zoom change in the shell would misalign them. The call is only valid once a frame exists.
 */
export function lockZoom(contents: WebContents): void {
  const apply = (): void => {
    contents.setZoomFactor(1);
    contents.setVisualZoomLevelLimits(1, 1).catch(() => undefined);
  };
  contents.on('did-finish-load', apply);
}

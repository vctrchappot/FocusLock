import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BrowserWindow, app, net, protocol, session } from 'electron';
import { IPC } from '../shared/ipc';
import { findUnsafeLaunchSwitch, parseLaunchOptions, UNSAFE_LAUNCH_EXIT_CODE } from './args';
import { resolveAssetPath } from './asset-path';
import { loadWorkspaceFile } from './config';
import { lockDownShellContents, lockZoom } from './enforcement';
import { registerIpc, type IpcContext } from './ipc';
import { originOf } from './ipc-guard';
import { installMenu } from './menu';
import { NoticeBus } from './notices';
import { WorkspaceRuntime } from './runtime';
import { isShellRequestAllowed } from './shell-guard';
import { redeemSession, sessionBackend } from './session-code';
import { SessionStore } from './storage/session-store';

const SHELL_SCHEME = 'focuslock-app';
const SHELL_ORIGIN = `${SHELL_SCHEME}://shell`;

if (app.isPackaged) {
  const unsafeSwitch = findUnsafeLaunchSwitch(app.commandLine);
  if (unsafeSwitch) {
    console.error(`FocusLock refused the unsafe Chromium switch --${unsafeSwitch}.`);
    app.exit(UNSAFE_LAUNCH_EXIT_CODE);
  }

  // Remote debugging is removed before the trusted shell is created.
  for (const name of ['remote-debugging-port', 'remote-debugging-address', 'remote-debugging-pipe']) {
    app.commandLine.removeSwitch(name);
  }
}

// Chromium sandbox for every renderer, independent of per-window settings.
app.enableSandbox();
protocol.registerSchemesAsPrivileged([{ scheme: SHELL_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

// Test/dev only: isolate persisted state. Ignored in packaged builds.
if (!app.isPackaged && process.env.FOCUSLOCK_USER_DATA) app.setPath('userData', process.env.FOCUSLOCK_USER_DATA);

const SHELL_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

// Baseline for *every* web contents that ever gets created, whatever its origin.
app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-attach-webview', (event) => event.preventDefault());
});

app.on('window-all-closed', () => app.quit());

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  void app.whenReady().then(start);
}

function start(): void {
  const options = parseLaunchOptions(process.argv.slice(1));
  const configPath = options.workspacePath ?? join(app.getAppPath(), 'resources', 'workspaces', 'industrialisierung.json');
  const hasBackendEnv = !app.isPackaged && ['FOCUSLOCK_SUPABASE_URL', 'FOCUSLOCK_SUPABASE_KEY', 'FOCUSLOCK_TRUSTED_KEYS'].some((key) => process.env[key] !== undefined);
  const clientConfigPath = join(app.getAppPath(), 'resources', app.isPackaged ? 'client-config.json' : 'client-config.local.json');
  const managed = app.isPackaged || hasBackendEnv || (!options.workspacePath && existsSync(clientConfigPath));
  const config = managed ? null : loadWorkspaceFile(configPath);
  const backend = managed ? sessionBackend(process.env, hasBackendEnv ? undefined : clientConfigPath) : null;

  const devServerUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL;
  const allowShellDevTools = !app.isPackaged && process.env.FOCUSLOCK_DEVTOOLS === '1';
  const rendererRoot = join(__dirname, '../renderer');

  // Trusted shell session: serves only our own bundle and has no network access.
  const shellSession = session.fromPartition('focuslock-shell');
  shellSession.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: !isShellRequestAllowed(details.url, devServerUrl) });
  });
  shellSession.protocol.handle(SHELL_SCHEME, async (request) => {
    const url = new URL(request.url);
    if (url.hostname !== 'shell') return new Response('Not found', { status: 404 });
    const file = resolveAssetPath(rendererRoot, url.pathname);
    if (!file) return new Response('Forbidden', { status: 403 });
    const upstream = await net.fetch(pathToFileURL(file).toString());
    const headers = new Headers(upstream.headers);
    headers.set('Content-Security-Policy', SHELL_CSP);
    headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(upstream.body, { status: upstream.status, headers });
  });

  installMenu();

  const window = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 620,
    show: false,
    backgroundColor: '#fafafa',
    title: 'FocusLock',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 14 },
    webPreferences: {
      session: shellSession,
      preload: join(__dirname, '../preload/shell.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: false,
      devTools: allowShellDevTools,
    },
  });
  const shell = window.webContents;
  lockDownShellContents(shell, shellSession);
  lockZoom(shell);

  const notices = new NoticeBus((notice) => {
    if (!shell.isDestroyed()) shell.send(IPC.notice, notice);
  });

  function activate(loaded: Extract<ReturnType<typeof loadWorkspaceFile>, { ok: true }>, storageId: string): void {
    const { workspace, policy } = loaded.loaded;
    const store = new SessionStore(join(app.getPath('userData'), 'sessions'), storageId);
    if (!managed && options.resetSession) store.reset();
    const runtime = new WorkspaceRuntime({
      workspace,
      policy,
      store,
      notices,
      sitePreloadPath: join(__dirname, '../preload/site.cjs'),
    });
    try {
      runtime.attach(window);
    } catch (error) {
      runtime.dispose();
      throw error;
    }
    ctx.runtime = runtime;
    ctx.configSha256 = loaded.sha256;
  }

  let joining = false;
  const ctx: IpcContext = {
    registry: { shellWebContentsId: shell.id, shellOrigin: (devServerUrl ? originOf(devServerUrl) : null) ?? SHELL_ORIGIN },
    runtime: null,
    assignment: null,
    hasHints: null,
    fetchHints: null,
    platform: process.platform,
    configSha256: null,
    configSource: config?.source ?? (hasBackendEnv ? 'FOCUSLOCK_*' : 'client-config.json'),
    clientConfigInvalid: managed && backend === null,
    configIssues: config && !config.ok ? config.issues : [],
    ...(backend && {
      join: async (code) => {
        if (joining) return 'unavailable';
        joining = true;
        try {
          const result = await redeemSession(backend, code, getClientId());
          if ('reason' in result) return result.reason;
          if (window.isDestroyed()) return 'unavailable';
          activate(result.config, result.codeId);
          ctx.assignment = result.assignment ?? null;
          ctx.hasHints = result.hasHints;
          ctx.fetchHints = result.fetchHints;
          return null;
        } catch {
          return 'unavailable';
        } finally {
          joining = false;
        }
      },
    }),
  };
  if (config?.ok) activate(config, config.loaded.workspace.id);
  registerIpc(ctx);

  window.once('ready-to-show', () => window.show());
  window.on('closed', () => ctx.runtime?.dispose());
  void window.loadURL(devServerUrl ?? `${SHELL_ORIGIN}/index.html`);
}


function getClientId(): string {
  const directory = app.getPath('userData');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const path = join(directory, 'client-id');
  try {
    return z.uuid().parse(readFileSync(path, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    const id = randomUUID();
    writeFileSync(path, id, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    return id;
  }
}

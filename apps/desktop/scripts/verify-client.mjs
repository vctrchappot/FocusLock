import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { FuseState, FuseV1Options, getCurrentFuseWire } from '@electron/fuses';

const SUPPORTED_PLATFORMS = new Set(['darwin', 'win32', 'linux']);

export async function verifyClient(argv = process.argv.slice(2), options = {}) {
  const normalizedArgv = argv[0] === '--' ? argv.slice(1) : argv;
  const { values: { notarized }, positionals } = parseArgs({
    args: normalizedArgv,
    options: { notarized: { type: 'boolean', default: false } },
    allowPositionals: true,
  });
  if (positionals.length > 1) throw new Error('Provide at most one app bundle or executable path.');

  const platform = process.platform;
  if (options.requirePlatform && platform !== options.requirePlatform) {
    throw new Error(`Expected host platform ${options.requirePlatform}, got ${platform}.`);
  }
  if (!SUPPORTED_PLATFORMS.has(platform)) {
    throw new Error(`Unsupported verification platform: ${platform}.`);
  }
  if (notarized && platform !== 'darwin') {
    throw new Error('Notarization verification is only supported on macOS.');
  }

  const target = resolve(positionals[0] ?? defaultTargetPath(platform, notarized));
  const executable = resolveExecutable(platform, target);
  if (!existsSync(executable)) throw new Error(`Packaged executable not found: ${executable}`);

  if (platform === 'darwin') {
    execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', target], { stdio: 'inherit' });
    if (notarized) {
      execFileSync('/usr/bin/codesign', [
        '--verify',
        '-R', '=anchor apple generic and certificate leaf[field.1.2.840.113635.100.6.1.13] exists',
        target,
      ], { stdio: 'inherit' });
      execFileSync('/usr/bin/xcrun', ['stapler', 'validate', target], { stdio: 'inherit' });
      execFileSync('/usr/sbin/spctl', ['--assess', '--type', 'execute', '--verbose=2', target], { stdio: 'inherit' });
    }
  }

  await verifyFuses(platform, platform === 'darwin' ? target : executable);

  const modes = platform === 'win32' ? ['port'] : ['port', 'pipe'];
  const failures = [];
  for (const mode of modes) {
    try {
      await verifyLaunch(platform, executable, mode);
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length) throw new AggregateError(failures, 'Packaged startup checks failed.');

  for (const [name, argument] of [
    ['no-sandbox', '--no-sandbox'],
    ['disable-web-security', '--disable-web-security'],
    ['ignore-certificate-errors', '--ignore-certificate-errors'],
    ['proxy-server', '--proxy-server=http://127.0.0.1:1'],
    ['host-resolver-rules', '--host-resolver-rules=MAP * 127.0.0.1'],
  ]) {
    await verifyRejectedLaunch(platform, executable, name, argument);
  }
  console.log(`Packaged FocusLock (${platform}) passed fuse, Chromium debugging, and unsafe launch switch checks.`);
}

function defaultTargetPath(platform, notarized) {
  if (platform === 'darwin') {
    const folder = notarized ? 'macos-notarized' : 'macos';
    return fileURLToPath(new URL(`../dist/${folder}/FocusLock-darwin-${process.arch}/FocusLock.app`, import.meta.url));
  }
  if (platform === 'win32') {
    return fileURLToPath(new URL(`../dist/windows/FocusLock-win32-${process.arch}/FocusLock.exe`, import.meta.url));
  }
  return fileURLToPath(new URL(`../dist/linux/FocusLock-linux-${process.arch}/FocusLock`, import.meta.url));
}

function resolveExecutable(platform, target) {
  if (platform === 'darwin') return join(target, 'Contents', 'MacOS', 'FocusLock');
  if (existsSync(target) && statSync(target).isDirectory()) {
    return join(target, platform === 'win32' ? 'FocusLock.exe' : 'FocusLock');
  }
  return target;
}

async function verifyFuses(platform, fuseTarget) {
  const wire = await getCurrentFuseWire(fuseTarget);
  const expected = [
    ['RunAsNode', FuseV1Options.RunAsNode, FuseState.DISABLE],
    ['EnableNodeOptionsEnvironmentVariable', FuseV1Options.EnableNodeOptionsEnvironmentVariable, FuseState.DISABLE],
    ['EnableNodeCliInspectArguments', FuseV1Options.EnableNodeCliInspectArguments, FuseState.DISABLE],
    ['OnlyLoadAppFromAsar', FuseV1Options.OnlyLoadAppFromAsar, FuseState.ENABLE],
  ];
  if (platform === 'darwin' || platform === 'win32') {
    expected.push(['EnableEmbeddedAsarIntegrityValidation', FuseV1Options.EnableEmbeddedAsarIntegrityValidation, FuseState.ENABLE]);
  }
  for (const [label, option, state] of expected) {
    if (wire[option] !== state) {
      throw new Error(`Expected Electron fuse ${label} to be ${state}, got ${wire[option]}.`);
    }
  }
}

async function verifyRejectedLaunch(platform, executable, name, argument) {
  const profile = await mkdtemp(join(tmpdir(), 'focuslock-package-check-'));
  try {
    const result = spawnSync(executable, [
      `--user-data-dir=${profile}`,
      argument,
    ], {
      encoding: 'utf8',
      timeout: 12_000,
      killSignal: 'SIGKILL',
      env: { ...process.env, ELECTRON_ENABLE_LOGGING: '1' },
    });
    if (result.error) throw result.error;
    const expectedMessage = `refused the unsafe Chromium switch --${name}.`;
    const missingMessage = (platform !== 'win32' || result.stderr.length > 0) && !result.stderr.includes(expectedMessage);
    if (result.status !== 78 || missingMessage) {
      throw new Error(`Unexpected result for --${name}: exit ${result.status}, ${result.stderr.trim()}`);
    }
  } finally {
    await rm(profile, { force: true, recursive: true, maxRetries: 5, retryDelay: 200 });
  }
}

async function verifyLaunch(platform, executable, mode) {
  const profile = await mkdtemp(join(tmpdir(), 'focuslock-package-check-'));
  const stdio = mode === 'pipe'
    ? ['ignore', 'ignore', 'pipe', 'pipe', 'pipe']
    : ['ignore', 'ignore', 'pipe'];
  const app = spawn(executable, [
    `--user-data-dir=${profile}`,
    mode === 'port' ? '--remote-debugging-port=0' : '--remote-debugging-pipe',
  ], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', ELECTRON_ENABLE_LOGGING: '1' },
    stdio,
  });
  const closed = new Promise((done) => app.once('close', done));
  let diagnostics = '';
  let failure;
  app.on('error', (error) => { failure = error; });
  app.stderr?.setEncoding('utf8').on('data', (chunk) => { diagnostics += chunk; });
  const requests = mode === 'pipe' ? app.stdio[3] : null;
  const responses = mode === 'pipe' ? app.stdio[4] : null;
  requests?.on('error', (error) => {
    if (error.code !== 'EPIPE') failure = error;
  });
  responses?.on('error', (error) => { failure = error; });
  let replied = false;
  responses?.on('data', () => { replied = true; });

  try {
    const deadline = Date.now() + (platform === 'win32' ? 20_000 : 12_000);
    let rendererStartedAt;
    let requested = false;
    while (Date.now() < deadline) {
      if (failure) throw failure;
      if (replied || /DevTools listening on/i.test(diagnostics) || existsSync(join(profile, 'DevToolsActivePort'))) {
        throw new Error(`Chromium debugging was exposed over ${mode}.`);
      }
      if (app.exitCode !== null || app.signalCode !== null) {
        throw new Error(`FocusLock exited during the ${mode} check: ${diagnostics.trim()}`);
      }
      if (rendererStartedAt === undefined && rendererIsRunning(platform, app.pid)) rendererStartedAt = Date.now();
      if (mode === 'pipe' && !requested && rendererStartedAt !== undefined && requests) {
        requested = true;
        requests.write('{"id":1,"method":"Browser.getVersion"}\0');
      }
      if (rendererStartedAt !== undefined && Date.now() - rendererStartedAt >= 1000) return;
      await setTimeout(platform === 'win32' ? 250 : 100);
    }
    throw new Error(`No FocusLock renderer started during the ${mode} check: ${diagnostics.trim()}`);
  } finally {
    terminateProcess(platform, app);
    await closed;
    await rm(profile, { force: true, recursive: true, maxRetries: 5, retryDelay: 200 });
  }
}

function terminateProcess(platform, child) {
  if (!child.pid) return;
  if (platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  child.kill();
}

function rendererIsRunning(platform, pid) {
  if (!pid) return false;
  if (platform === 'darwin') {
    try {
      return execFileSync('/usr/bin/pgrep', ['-P', String(pid), '-f', 'FocusLock Helper \\(Renderer\\)'], { encoding: 'utf8' }).trim().length > 0;
    } catch (error) {
      if (error.status === 1) return false;
      throw error;
    }
  }
  if (platform === 'linux') {
    return hasLinuxDescendantRenderer(pid);
  }
  const script = `@(Get-CimInstance Win32_Process -Filter "ParentProcessId=${pid}" | Where-Object { $_.CommandLine -like '*--type=renderer*' }).Count`;
  const result = spawnSync('powershell.exe', ['-NoProfile', '-Command', script], { encoding: 'utf8', timeout: 5_000 });
  if (result.error || result.status !== 0) return false;
  return Number(result.stdout.trim()) > 0;
}

function hasLinuxDescendantRenderer(rootPid) {
  // On Linux, Chromium spawns renderers under chrome-sandbox -> zygote rather than directly under the main PID.
  const output = execFileSync('ps', ['-eo', 'pid=,ppid=,args='], { encoding: 'utf8' });
  const childrenByParent = new Map();
  const argsByPid = new Map();
  for (const line of output.split('\n')) {
    const match = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
    if (!match) continue;
    const pid = Number(match[1]);
    const ppid = Number(match[2]);
    argsByPid.set(pid, match[3]);
    const list = childrenByParent.get(ppid);
    if (list) list.push(pid);
    else childrenByParent.set(ppid, [pid]);
  }
  const queue = [rootPid];
  const visited = new Set([rootPid]);
  while (queue.length > 0) {
    const current = queue.shift();
    for (const child of childrenByParent.get(current) ?? []) {
      if (visited.has(child)) continue;
      visited.add(child);
      if (argsByPid.get(child)?.includes('--type=renderer')) return true;
      queue.push(child);
    }
  }
  return false;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await verifyClient();
}

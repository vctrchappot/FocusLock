import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values: { notarized }, positionals } = parseArgs({
  options: { notarized: { type: 'boolean', default: false } },
  allowPositionals: true,
});
if (positionals.length > 1) throw new Error('Provide at most one app bundle path.');
const folder = notarized ? 'macos-notarized' : 'macos';
const defaultBundle = fileURLToPath(new URL(`../dist/${folder}/FocusLock-darwin-${process.arch}/FocusLock.app`, import.meta.url));
const bundle = resolve(positionals[0] ?? defaultBundle);
if (process.platform !== 'darwin') throw new Error('The packaged macOS client must be checked on a Mac.');

execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', bundle], { stdio: 'inherit' });
if (notarized) {
  execFileSync('/usr/bin/codesign', [
    '--verify',
    '-R', '=anchor apple generic and certificate leaf[field.1.2.840.113635.100.6.1.13] exists',
    bundle,
  ], { stdio: 'inherit' });
  execFileSync('/usr/bin/xcrun', ['stapler', 'validate', bundle], { stdio: 'inherit' });
  execFileSync('/usr/sbin/spctl', ['--assess', '--type', 'execute', '--verbose=2', bundle], { stdio: 'inherit' });
}
const failures = [];
for (const mode of ['port', 'pipe']) {
  try {
    await verifyLaunch(mode);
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
  await verifyRejectedLaunch(name, argument);
}
console.log('Packaged FocusLock passed the Chromium debugging and unsafe launch switch checks.');

async function verifyRejectedLaunch(name, argument) {
  const profile = await mkdtemp(join(tmpdir(), 'focuslock-package-check-'));
  try {
    const result = spawnSync(join(bundle, 'Contents', 'MacOS', 'FocusLock'), [
      `--user-data-dir=${profile}`,
      argument,
    ], { encoding: 'utf8', timeout: 8_000, killSignal: 'SIGKILL' });
    if (result.error) throw result.error;
    if (result.status !== 78 || !result.stderr.includes(`refused the unsafe Chromium switch --${name}.`)) {
      throw new Error(`Unexpected result for --${name}: exit ${result.status}, ${result.stderr.trim()}`);
    }
  } finally {
    await rm(profile, { force: true, recursive: true });
  }
}

async function verifyLaunch(mode) {
  const profile = await mkdtemp(join(tmpdir(), 'focuslock-package-check-'));
  const app = spawn(join(bundle, 'Contents', 'MacOS', 'FocusLock'), [
    `--user-data-dir=${profile}`,
    mode === 'port' ? '--remote-debugging-port=0' : '--remote-debugging-pipe',
  ], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'],
  });
  const closed = new Promise((done) => app.once('close', done));
  let diagnostics = '';
  let failure;
  app.on('error', (error) => { failure = error; });
  app.stderr.setEncoding('utf8').on('data', (chunk) => { diagnostics += chunk; });
  const [, , , requests, responses] = app.stdio;
  requests.on('error', (error) => {
    if (error.code !== 'EPIPE') failure = error;
  });
  responses.on('error', (error) => { failure = error; });
  let replied = false;
  responses.on('data', () => { replied = true; });

  try {
    const deadline = Date.now() + 10_000;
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
      if (rendererStartedAt === undefined && rendererIsRunning(app.pid)) rendererStartedAt = Date.now();
      if (mode === 'pipe' && !requested && rendererStartedAt !== undefined) {
        requested = true;
        requests.write('{"id":1,"method":"Browser.getVersion"}\0');
      }
      if (rendererStartedAt !== undefined && Date.now() - rendererStartedAt >= 1000) return;
      await setTimeout(100);
    }
    throw new Error(`No FocusLock renderer started during the ${mode} check: ${diagnostics.trim()}`);
  } finally {
    app.kill();
    await closed;
    await rm(profile, { force: true, recursive: true });
  }
}

function rendererIsRunning(pid) {
  try {
    return execFileSync('/usr/bin/pgrep', ['-P', String(pid), '-f', 'FocusLock Helper \\(Renderer\\)'], { encoding: 'utf8' }).trim().length > 0;
  } catch (error) {
    if (error.status === 1) return false;
    throw error;
  }
}

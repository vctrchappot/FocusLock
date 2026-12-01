import { execFile as execFileCallback } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { flipFuses, FuseVersion, FuseV1Options } from '@electron/fuses';
import { packager } from '@electron/packager';
import { z } from 'zod';

const execFile = promisify(execFileCallback);
const bundleId = 'org.focuslock.desktop';
const appDir = fileURLToPath(new URL('../', import.meta.url));
const SUPPORTED_PLATFORMS = new Set(['darwin', 'win32', 'linux']);

export async function packageClient(argv = process.argv.slice(2), options = {}) {
  const normalizedArgv = argv[0] === '--' ? argv.slice(1) : argv;
  const { values } = parseArgs({
    args: normalizedArgv,
    options: {
      'client-config': { type: 'string' },
      'electron-zip-dir': { type: 'string' },
      'notary-profile': { type: 'string' },
      archive: { type: 'boolean', default: false },
      dmg: { type: 'boolean', default: false },
    },
  });

  const platform = process.platform;
  if (options.requirePlatform && platform !== options.requirePlatform) {
    throw new Error(`Expected host platform ${options.requirePlatform}, got ${platform}.`);
  }
  if (!SUPPORTED_PLATFORMS.has(platform)) {
    throw new Error(`Unsupported packaging platform: ${platform}.`);
  }
  if (values.dmg && platform !== 'darwin') {
    throw new Error('DMG packaging is only supported on macOS.');
  }

  const identity = process.env.FOCUSLOCK_MAC_SIGN_IDENTITY?.trim() || '-';
  const notaryProfile = values['notary-profile']?.trim();
  if (values['notary-profile'] !== undefined) {
    if (platform !== 'darwin') throw new Error('Notarization is only supported on macOS.');
    if (!notaryProfile) throw new Error('Provide a non-empty notarytool keychain profile name.');
    if (!identity.startsWith('Developer ID Application: ')) {
      throw new Error('Notarization requires the full Developer ID Application identity in FOCUSLOCK_MAC_SIGN_IDENTITY.');
    }
    if (!values['client-config']) throw new Error('Provide the public client configuration for the notarized build.');
  }

  const clientConfig = values['client-config'] ? await readPublicConfig(values['client-config']) : null;
  const version = z.object({ version: z.string() }).parse(JSON.parse(await readFile(join(appDir, 'package.json'), 'utf8'))).version;
  const electronVersion = z.object({ version: z.string() }).parse(JSON.parse(await readFile(new URL(import.meta.resolve('electron/package.json')), 'utf8'))).version;
  const stage = await mkdtemp(join(tmpdir(), `focuslock-${platform}-`));

  try {
    await cp(join(appDir, 'out'), join(stage, 'out'), { recursive: true });
    await writeFile(join(stage, 'package.json'), JSON.stringify({ name: 'focuslock', version, main: 'out/main/index.cjs' }));
    if (clientConfig) {
      const configPath = join(stage, 'resources', 'client-config.json');
      await mkdir(dirname(configPath), { recursive: true });
      await writeFile(configPath, JSON.stringify(clientConfig));
    }

    const outFolder = platform === 'darwin'
      ? (notaryProfile ? 'macos-notarized' : 'macos')
      : (platform === 'win32' ? 'windows' : 'linux');

    const targets = await packager({
      dir: stage,
      out: join(appDir, 'dist', outFolder),
      name: 'FocusLock',
      platform,
      arch: process.arch,
      electronVersion,
      electronZipDir: values['electron-zip-dir'] ? resolve(values['electron-zip-dir']) : undefined,
      appBundleId: bundleId,
      asar: true,
      prune: false,
      overwrite: true,
      ...(platform === 'darwin' ? {
        // Ad-hoc signatures have no team ID for hardened runtime library validation.
        osxSign: identity === '-'
          ? { identity, identityValidation: false, optionsForFile: () => ({ hardenedRuntime: false }) }
          : { identity },
        ...(notaryProfile ? { osxNotarize: { keychainProfile: notaryProfile } } : {}),
      } : {}),
      ...(platform === 'win32' ? {
        win32metadata: { ProductName: 'FocusLock', FileDescription: 'FocusLock' },
      } : {}),
      afterExtract: [async ({ buildPath }) => {
        const fuseTarget = platform === 'darwin'
          ? join(buildPath, 'Electron.app')
          : join(buildPath, platform === 'win32' ? 'electron.exe' : 'electron');
        await flipFuses(fuseTarget, {
          version: FuseVersion.V1,
          [FuseV1Options.RunAsNode]: false,
          [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
          [FuseV1Options.EnableNodeCliInspectArguments]: false,
          // Embedded ASAR integrity validation is supported on macOS (Info.plist) and Windows (PE resources).
          [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: platform === 'darwin' || platform === 'win32',
          [FuseV1Options.OnlyLoadAppFromAsar]: true,
        });
      }],
    });

    const artifactName = platform === 'darwin' ? 'FocusLock.app' : (platform === 'win32' ? 'FocusLock.exe' : 'FocusLock');
    for (const target of targets) {
      const artifactPath = join(target, artifactName);
      console.log(artifactPath);
      if (values.archive) {
        const archivePath = await createDistributionArchive({ target, artifactPath, platform, arch: process.arch, version });
        const checksumPath = await writeSha256File(archivePath);
        console.log(archivePath);
        console.log(checksumPath);
      }
      if (values.dmg && platform === 'darwin') {
        const dmgPath = await createMacDmg({ target, appPath: artifactPath, arch: process.arch, version, identity, notaryProfile });
        const checksumPath = await writeSha256File(dmgPath);
        console.log(dmgPath);
        console.log(checksumPath);
      }
    }
  } finally {
    await rm(stage, { force: true, recursive: true, maxRetries: 5, retryDelay: 200 });
  }
}

async function createDistributionArchive({ target, artifactPath, platform, arch, version }) {
  const outDir = dirname(target);
  if (platform === 'darwin') {
    const zipPath = join(outDir, `FocusLock-${version}-darwin-${arch}.zip`);
    await rm(zipPath, { force: true });
    // ditto preserves macOS code signatures, extended attributes, and bundle symlinks.
    await execFile('ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', artifactPath, zipPath]);
    return zipPath;
  }
  if (platform === 'win32') {
    const zipPath = join(outDir, `FocusLock-${version}-win32-${arch}.zip`);
    await rm(zipPath, { force: true });
    await execFile('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Compress-Archive -LiteralPath '${target.replace(/'/g, "''")}' -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force`,
    ]);
    return zipPath;
  }
  const tarPath = join(outDir, `FocusLock-${version}-linux-${arch}.tar.gz`);
  await rm(tarPath, { force: true });
  await execFile('tar', ['-czf', tarPath, '-C', outDir, basename(target)]);
  return tarPath;
}

async function createMacDmg({ target, appPath, arch, version, identity, notaryProfile }) {
  const outDir = dirname(target);
  const dmgPath = join(outDir, `FocusLock-${version}-darwin-${arch}.dmg`);
  const dmgStage = await mkdtemp(join(tmpdir(), 'focuslock-dmg-'));
  try {
    // Copy via ditto so bundle signatures and symlinks stay intact inside the disk image.
    await execFile('ditto', [appPath, join(dmgStage, 'FocusLock.app')]);
    await symlink('/Applications', join(dmgStage, 'Applications'));
    await rm(dmgPath, { force: true });
    await execFile('hdiutil', ['create', '-volname', 'FocusLock', '-srcfolder', dmgStage, '-ov', '-format', 'UDZO', dmgPath]);
    if (identity.startsWith('Developer ID Application: ')) {
      await execFile('codesign', ['--force', '--sign', identity, '--timestamp', dmgPath]);
      if (notaryProfile) {
        await execFile('xcrun', ['notarytool', 'submit', dmgPath, '--keychain-profile', notaryProfile, '--wait']);
        await execFile('xcrun', ['stapler', 'staple', dmgPath]);
      }
    }
    return dmgPath;
  } finally {
    await rm(dmgStage, { force: true, recursive: true, maxRetries: 5, retryDelay: 200 });
  }
}

async function writeSha256File(filePath) {
  const hash = createHash('sha256');
  await new Promise((resolveHash, rejectHash) => {
    const stream = createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', rejectHash);
    stream.on('end', resolveHash);
  });
  const checksumPath = `${filePath}.sha256`;
  await writeFile(checksumPath, `${hash.digest('hex')}  ${basename(filePath)}\n`, 'utf8');
  return checksumPath;
}

async function readPublicConfig(path) {
  const schema = z.strictObject({
    backend: z.strictObject({
      url: z.url(),
      anonKey: z.string(),
    }),
    trustedKeys: z.array(z.strictObject({
      keyId: z.string().min(1).max(64),
      publicKey: z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
    })).min(1).max(16),
  });
  const parsed = schema.safeParse(JSON.parse(await readFile(path, 'utf8')));
  if (!parsed.success) throw new Error('Expected a public FocusLock client configuration.');
  const { backend, trustedKeys } = parsed.data;
  const url = new URL(backend.url);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!(url.protocol === 'https:' || (local && url.protocol === 'http:')) || url.username || url.password) {
    throw new Error('The backend URL must use HTTPS or local HTTP and contain no credentials.');
  }
  if (!backend.anonKey.startsWith('sb_publishable_')) {
    const claims = backend.anonKey.split('.')[1];
    const role = claims ? JSON.parse(Buffer.from(claims, 'base64url').toString('utf8'))?.role : null;
    if (role !== 'anon') throw new Error('Use a publishable or legacy anon key for the client.');
  }
  if (new Set(trustedKeys.map((key) => key.keyId)).size !== trustedKeys.length) {
    throw new Error('The client configuration has duplicate signing key IDs.');
  }
  return parsed.data;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await packageClient();
}

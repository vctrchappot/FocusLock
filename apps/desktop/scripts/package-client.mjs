import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { flipFuses, FuseVersion, FuseV1Options } from '@electron/fuses';
import { packager } from '@electron/packager';
import { z } from 'zod';

const bundleId = 'org.focuslock.desktop';
const appDir = fileURLToPath(new URL('../', import.meta.url));
const SUPPORTED_PLATFORMS = new Set(['darwin', 'win32', 'linux']);

export async function packageClient(argv = process.argv.slice(2), options = {}) {
  const { values } = parseArgs({
    args: argv,
    options: {
      'client-config': { type: 'string' },
      'electron-zip-dir': { type: 'string' },
      'notary-profile': { type: 'string' },
    },
  });

  const platform = process.platform;
  if (options.requirePlatform && platform !== options.requirePlatform) {
    throw new Error(`Expected host platform ${options.requirePlatform}, got ${platform}.`);
  }
  if (!SUPPORTED_PLATFORMS.has(platform)) {
    throw new Error(`Unsupported packaging platform: ${platform}.`);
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
    for (const target of targets) console.log(join(target, artifactName));
  } finally {
    await rm(stage, { force: true, recursive: true, maxRetries: 5, retryDelay: 200 });
  }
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

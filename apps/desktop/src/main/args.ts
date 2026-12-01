export interface LaunchOptions {
  /** Path given via `--workspace=<path>`; undefined means "use the bundled sample". */
  readonly workspacePath: string | undefined;
  readonly resetSession: boolean;
}

/** Parses the few supported command-line flags. Unknown flags are ignored (Chromium adds its own). */
export function parseLaunchOptions(argv: readonly string[]): LaunchOptions {
  let workspacePath: string | undefined;
  let resetSession = false;
  for (const arg of argv) {
    if (arg.startsWith('--workspace=')) {
      const value = arg.slice('--workspace='.length);
      if (value !== '') workspacePath = value;
    } else if (arg === '--reset-session') {
      resetSession = true;
    }
  }
  return { workspacePath, resetSession };
}


export const UNSAFE_LAUNCH_EXIT_CODE = 78;

// These switches can change Chromium behaviour before ready. Refuse the launch
// instead of assuming a late change can restore all of the security defaults.
const UNSAFE_LAUNCH_SWITCHES = [
  'no-sandbox',
  'disable-setuid-sandbox',
  'disable-seccomp-filter-sandbox',
  'disable-web-security',
  'allow-running-insecure-content',
  'ignore-certificate-errors',
  'ignore-certificate-errors-spki-list',
  'allow-insecure-localhost',
  'host-rules',
  'host-resolver-rules',
  'no-proxy-server',
  'proxy-server',
  'proxy-pac-url',
  'proxy-bypass-list',
  'proxy-auto-detect',
] as const;

export function findUnsafeLaunchSwitch(commandLine: { hasSwitch(name: string): boolean }): string | undefined {
  return UNSAFE_LAUNCH_SWITCHES.find((name) => commandLine.hasSwitch(name));
}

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

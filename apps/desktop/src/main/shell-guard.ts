/**
 * The trusted shell renderer loads nothing but its own bundle. Everything else (including any
 * network access) is cancelled at the session level.
 */
export function isShellRequestAllowed(rawUrl: string, devServerOrigin: string | undefined): boolean {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  if (url.protocol === 'focuslock-app:') return url.hostname === 'shell';
  // `data:` is used by bundled assets (inlined icons/fonts).
  if (url.protocol === 'data:') return true;
  if (devServerOrigin !== undefined) {
    const dev = new URL(devServerOrigin);
    if (url.origin === dev.origin) return true;
    if (url.protocol === 'ws:' && url.host === dev.host) return true; // HMR
  }
  return false;
}

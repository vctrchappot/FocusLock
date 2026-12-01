import { resolve, sep } from 'node:path';

/**
 * Maps the path of a `focuslock-app://shell/...` URL to a file below `root`.
 * Returns null for anything that would leave `root` (traversal, encoded separators, NUL bytes).
 */
export function resolveAssetPath(root: string, urlPathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) return null;
  const relative = decoded === '/' || decoded === '' ? '/index.html' : decoded;
  const base = resolve(root);
  const target = resolve(base, `.${relative}`);
  return target === base || target.startsWith(base + sep) ? target : null;
}

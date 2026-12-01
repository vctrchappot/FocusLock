import type { OriginPattern, PathPattern } from '@focuslock/policy-schema';

const DEFAULT_PORTS: Record<string, number> = { 'http:': 80, 'https:': 443 };

/**
 * Structured origin match. The host is compared label-wise via `endsWith('.' + base)`,
 * never by prefix, so `wikipedia.org.evil.test`, `evilwikipedia.org` and the apex
 * (for `*.wikipedia.org`) do not match.
 */
export function matchOrigin(pattern: OriginPattern, url: URL): boolean {
  if (url.protocol !== `${pattern.scheme}:`) return false;
  const port = url.port === '' ? DEFAULT_PORTS[url.protocol] : Number(url.port);
  if (port !== pattern.port) return false;
  const host = url.hostname;
  if (pattern.subdomains) return host.endsWith(`.${pattern.host}`);
  return host === pattern.host;
}

/** RFC 3986 normalisation of a path segment: decode unreserved characters, upper-case remaining escapes. */
export function normalizeSegment(segment: string): string {
  return segment.replace(/%[0-9a-f]{2}/gi, (escape) => {
    const char = String.fromCharCode(Number.parseInt(escape.slice(1), 16));
    return /[A-Za-z0-9\-._~]/.test(char) ? char : escape.toUpperCase();
  });
}

/** Matches an already-canonical URL pathname (always starts with "/"). */
export function matchPath(pattern: PathPattern, pathname: string): boolean {
  const segments = pathname.slice(1).split('/').map(normalizeSegment);
  const expected = pattern.segments;
  if (pattern.multi ? segments.length < expected.length : segments.length !== expected.length) return false;
  return expected.every((segment, index) => {
    const actual = segments[index] as string;
    if (segment.kind === 'any') return actual !== '';
    return actual === normalizeSegment(segment.value);
  });
}

/** Every query parameter must be allow-listed; unknown parameters make the rule not match. */
export function matchQuery(allowed: ReadonlyMap<string, readonly string[]>, params: URLSearchParams): boolean {
  for (const [key, value] of params) {
    const accepted = allowed.get(key);
    if (!accepted) return false;
    if (!accepted.includes('*') && !accepted.includes(value)) return false;
  }
  return true;
}

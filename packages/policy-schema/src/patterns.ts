/**
 * Structured parsers for origin and path patterns.
 *
 * These are part of the schema package (not the engine) because the schema
 * refinements must reject malformed patterns at configuration time. The policy
 * engine reuses the very same parsers so that validation and evaluation can
 * never disagree.
 *
 * Nothing in here uses string-prefix checks to reason about hosts.
 */

export interface OriginPattern {
  readonly scheme: 'http' | 'https';
  /** Canonical (lower-case, punycode) host without wildcard prefix and without port. */
  readonly host: string;
  /** `*.example.org`: matches any proper subdomain, never the apex itself. */
  readonly subdomains: boolean;
  readonly port: number;
}

const DEFAULT_PORTS = { http: 80, https: 443 } as const;

export function isIpLiteral(hostname: string): boolean {
  return hostname.startsWith('[') || /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname);
}

/**
 * Accepts `scheme://host[:port]` and `scheme://*.host[:port]`.
 * Returns `null` for anything else (paths, credentials, trailing dots, `*.tld`, ...).
 */
export function parseOriginPattern(raw: string): OriginPattern | null {
  const match = /^(https?):\/\/(\*\.)?([^/?#@\s*\\]+)$/i.exec(raw);
  if (!match) return null;
  const scheme = (match[1] as string).toLowerCase() as 'http' | 'https';
  const wildcard = match[2] !== undefined;

  let url: URL;
  try {
    url = new URL(`${scheme}://${match[3] as string}`);
  } catch {
    return null;
  }
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;

  const host = url.hostname;
  if (host === '' || host.endsWith('.')) return null;
  if (wildcard) {
    // A wildcard needs a registrable-looking base (>= 2 labels) and must not be an IP.
    if (isIpLiteral(host) || host.split('.').length < 2) return null;
  }
  const port = url.port === '' ? DEFAULT_PORTS[scheme] : Number(url.port);
  return { scheme, host, subdomains: wildcard, port };
}

export type PathSegment = { readonly kind: 'literal'; readonly value: string } | { readonly kind: 'any' };

export interface PathPattern {
  readonly segments: readonly PathSegment[];
  /** A trailing `**`: the remaining segments (zero or more) are accepted. */
  readonly multi: boolean;
}

/**
 * Path patterns are matched segment-wise:
 *  - `/wiki/Industrialisierung`  exact path
 *  - `/wiki/*`                   exactly one arbitrary non-empty segment
 *  - `/wiki/**`                  zero or more further segments (last position only)
 * Partial wildcards such as `/wiki/Ind*` are intentionally unsupported.
 */
export function parsePathPattern(raw: string): PathPattern | null {
  if (!raw.startsWith('/') || /[?#\\\s]/.test(raw)) return null;
  const parts = raw.slice(1).split('/');
  const segments: PathSegment[] = [];
  let multi = false;

  for (const [index, part] of parts.entries()) {
    const isLast = index === parts.length - 1;
    if (part === '**') {
      if (!isLast) return null;
      multi = true;
      continue;
    }
    if (part === '*') {
      segments.push({ kind: 'any' });
      continue;
    }
    if (part.includes('*')) return null;
    if (part === '' && !isLast) return null; // "//" is never meaningful
    if (part === '') {
      segments.push({ kind: 'literal', value: '' }); // trailing slash
      continue;
    }
    const canonical = canonicalizeSegment(part);
    if (canonical === null) return null;
    segments.push({ kind: 'literal', value: canonical });
  }
  return { segments, multi };
}

/** Canonical percent-encoding of a single literal path segment, as the WHATWG URL parser would produce it. */
export function canonicalizeSegment(segment: string): string | null {
  try {
    const pathname = new URL(`http://h/${segment}`).pathname;
    // "." / ".." (also percent-encoded) collapse and would escape the intended prefix.
    if (pathname === '/' || pathname.split('/').length !== 2) return null;
    return pathname.slice(1);
  } catch {
    return null;
  }
}

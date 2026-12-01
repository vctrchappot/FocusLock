import { compilePolicy, evaluateRequest, type CompiledPolicy, type NetworkReason } from '@focuslock/policy-engine';
import type { Policy, ResourceType } from '@focuslock/policy-schema';

export interface DiscoveredDependency {
  readonly url: string;
  readonly resourceType: ResourceType;
}

export interface OriginDependency {
  /** Normalized origin ("https://upload.wikimedia.org") or scheme/label for non-http(s) URLs. */
  readonly origin: string;
  /** Whether the origin is a valid http(s) origin that can be added to a network rule. */
  readonly isHttpOrigin: boolean;
  readonly kind: 'navigation' | 'resource';
  readonly allowed: boolean;
  readonly reason: NetworkReason;
  readonly resourceTypes: readonly ResourceType[];
  readonly count: number;
  readonly examples: readonly string[];
}

export interface PageDependencyReport {
  readonly startUrl: string;
  readonly finalUrl: string;
  readonly dependencies: readonly OriginDependency[];
}

const IGNORED_SCHEMES = /^(?:javascript|mailto|tel|about|sms|geo):/i;
const FONT_EXT = /\.(?:woff2?|ttf|otf|eot)(?:[?#]|$)/i;
const STYLE_BLOCK_RE = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
const TAG_RE = /<([a-z][a-z0-9-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
const ATTR_RE = /([a-z][a-z0-9:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gi;

const FETCHED_LINK_RELS = new Set(['stylesheet', 'icon', 'shortcut', 'apple-touch-icon', 'mask-icon', 'preload', 'modulepreload', 'manifest']);

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&#38;/g, '&')
    .replace(/&#x26;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function parseAttributes(raw: string): Map<string, string> {
  const attrs = new Map<string, string>();
  ATTR_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ATTR_RE.exec(raw)) !== null) {
    const name = match[1]?.toLowerCase();
    if (!name) continue;
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    attrs.set(name, decodeHtmlEntities(value.trim()));
  }
  return attrs;
}

/**
 * Parses an HTML `srcset` attribute into individual URL candidates, tolerating commas inside
 * URL paths (e.g. CDN transform paths) as long as candidates are separated per HTML spec.
 */
function parseSrcset(value: string): string[] {
  const urls: string[] = [];
  let i = 0;
  const len = value.length;
  while (i < len) {
    while (i < len && /[\s,]/.test(value[i] ?? '')) i += 1;
    if (i >= len) break;
    const start = i;
    while (i < len && !/\s/.test(value[i] ?? '')) i += 1;
    let candidate = value.slice(start, i);
    // If the URL ended with a trailing comma (no descriptor), strip it; otherwise skip the descriptor to the next comma.
    if (candidate.endsWith(',')) {
      candidate = candidate.replace(/,+$/, '');
    } else {
      while (i < len && value[i] !== ',') i += 1;
      if (i < len && value[i] === ',') i += 1;
    }
    if (candidate) urls.push(candidate);
  }
  return urls;
}

function linkResourceType(relAttr: string, asAttr: string): ResourceType | null {
  const tokens = relAttr
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0 || !tokens.some((token) => FETCHED_LINK_RELS.has(token))) return null;
  if (tokens.includes('stylesheet')) return 'stylesheet';
  if (tokens.includes('modulepreload')) return 'script';
  if (tokens.includes('preload')) {
    switch (asAttr.toLowerCase()) {
      case 'style':
        return 'stylesheet';
      case 'script':
        return 'script';
      case 'image':
        return 'image';
      case 'font':
        return 'font';
      case 'audio':
      case 'video':
        return 'media';
      case 'fetch':
        return 'xhr';
      default:
        return 'other';
    }
  }
  if (tokens.includes('icon') || tokens.includes('apple-touch-icon') || tokens.includes('mask-icon')) return 'image';
  return 'other';
}

function resolveCandidate(raw: string, baseUrl: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('#') || IGNORED_SCHEMES.test(trimmed)) return null;
  try {
    return new URL(trimmed, baseUrl).href;
  } catch {
    return null;
  }
}

function extractCssDependencies(css: string, baseUrl: string, out: DiscoveredDependency[]): void {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  // @import "url" or @import url(...)
  const importRe = /@import\s+(?:url\(\s*(?:"([^"]+)"|'([^']+)'|([^)\s'"]+))\s*\)|"([^"]+)"|'([^']+)')/gi;
  let match: RegExpExecArray | null;
  while ((match = importRe.exec(stripped)) !== null) {
    const raw = match[1] ?? match[2] ?? match[3] ?? match[4] ?? match[5];
    const resolved = raw ? resolveCandidate(raw, baseUrl) : null;
    if (resolved) out.push({ url: resolved, resourceType: 'stylesheet' });
  }
  // Remaining url(...) references (skipping those immediately inside @import which we already captured)
  const withoutImports = stripped.replace(importRe, '');
  const urlRe = /url\(\s*(?:"([^"]+)"|'([^']+)'|([^)\s'"]+))\s*\)/gi;
  while ((match = urlRe.exec(withoutImports)) !== null) {
    const raw = match[1] ?? match[2] ?? match[3];
    const resolved = raw ? resolveCandidate(raw, baseUrl) : null;
    if (!resolved) continue;
    out.push({ url: resolved, resourceType: FONT_EXT.test(resolved) ? 'font' : 'image' });
  }
}

/**
 * Extracts static subresource references from an HTML document.
 * Does not execute JavaScript; dynamically fetched resources only appear at runtime.
 */
export function extractHtmlDependencies(html: string, documentUrl: string): DiscoveredDependency[] {
  const withoutComments = html.replace(/<!--[\s\S]*?-->/g, '');

  // Respect the first valid <base href="..."> tag when resolving relative URLs.
  let baseUrl = documentUrl;
  TAG_RE.lastIndex = 0;
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = TAG_RE.exec(withoutComments)) !== null) {
    if (tagMatch[1]?.toLowerCase() === 'base') {
      const attrs = parseAttributes(tagMatch[2] ?? '');
      const href = attrs.get('href');
      if (href) {
        const resolved = resolveCandidate(href, documentUrl);
        if (resolved) baseUrl = resolved;
      }
      break;
    }
  }

  const found: DiscoveredDependency[] = [];
  const push = (raw: string | undefined, resourceType: ResourceType): void => {
    if (!raw) return;
    const resolved = resolveCandidate(raw, baseUrl);
    if (resolved) found.push({ url: resolved, resourceType });
  };

  // Remove script bodies before tag scanning so HTML-like strings inside inline JS are not misread as tags.
  const withoutScriptBodies = withoutComments.replace(/(<script\b[^>]*>)[\s\S]*?(<\/script>)/gi, '$1$2');

  TAG_RE.lastIndex = 0;
  while ((tagMatch = TAG_RE.exec(withoutScriptBodies)) !== null) {
    const tag = tagMatch[1]?.toLowerCase();
    if (!tag) continue;
    const attrs = parseAttributes(tagMatch[2] ?? '');

    switch (tag) {
      case 'img':
        push(attrs.get('src'), 'image');
        for (const candidate of parseSrcset(attrs.get('srcset') ?? '')) push(candidate, 'image');
        break;
      case 'script':
        push(attrs.get('src'), 'script');
        break;
      case 'link': {
        const type = linkResourceType(attrs.get('rel') ?? '', attrs.get('as') ?? '');
        if (type) push(attrs.get('href'), type);
        break;
      }
      case 'source':
        push(attrs.get('src'), 'media');
        for (const candidate of parseSrcset(attrs.get('srcset') ?? '')) push(candidate, 'image');
        break;
      case 'video':
        push(attrs.get('src'), 'media');
        push(attrs.get('poster'), 'image');
        break;
      case 'audio':
        push(attrs.get('src'), 'media');
        break;
      case 'iframe':
        push(attrs.get('src'), 'subFrame');
        break;
      case 'embed':
        push(attrs.get('src'), 'object');
        break;
      case 'object':
        push(attrs.get('data'), 'object');
        break;
      default:
        break;
    }

    const inlineStyle = attrs.get('style');
    if (inlineStyle && inlineStyle.includes('url(')) {
      extractCssDependencies(inlineStyle, baseUrl, found);
    }
  }

  STYLE_BLOCK_RE.lastIndex = 0;
  let styleMatch: RegExpExecArray | null;
  while ((styleMatch = STYLE_BLOCK_RE.exec(withoutScriptBodies)) !== null) {
    const css = styleMatch[1];
    if (css) extractCssDependencies(css, baseUrl, found);
  }

  return found;
}

function originLabel(url: string): { origin: string; isHttpOrigin: boolean } {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return { origin: parsed.origin, isHttpOrigin: true };
    }
    return { origin: parsed.protocol, isHttpOrigin: false };
  } catch {
    return { origin: url, isHttpOrigin: false };
  }
}

function reasonPriority(reason: NetworkReason): number {
  switch (reason) {
    case 'denied-by-rule':
      return 4;
    case 'scheme-not-allowed':
    case 'credentials-in-url':
    case 'invalid-url':
      return 3;
    case 'no-matching-rule':
      return 2;
    default:
      return 1;
  }
}

/**
 * Evaluates redirect targets and HTML subresource references against a workspace policy using the
 * exact same network policy engine as the desktop client.
 */
export function evaluatePageDependencies(
  policyOrCompiled: Policy | CompiledPolicy,
  input: {
    readonly startUrl: string;
    readonly finalUrl: string;
    readonly redirectHops?: readonly string[];
    readonly html: string;
  },
): PageDependencyReport {
  const compiled = 'navigation' in policyOrCompiled ? policyOrCompiled : compilePolicy(policyOrCompiled);
  const requests: DiscoveredDependency[] = [
    ...(input.redirectHops ?? []).map((url): DiscoveredDependency => ({ url, resourceType: 'mainFrame' })),
    ...extractHtmlDependencies(input.html, input.finalUrl),
  ];

  interface Bucket {
    origin: string;
    isHttpOrigin: boolean;
    kind: 'navigation' | 'resource';
    allowed: boolean;
    reason: NetworkReason;
    resourceTypes: Set<ResourceType>;
    count: number;
    examples: string[];
  }

  const buckets = new Map<string, Bucket>();

  for (const req of requests) {
    const decision = evaluateRequest(compiled, { url: req.url, method: 'GET', resourceType: req.resourceType });
    const { origin, isHttpOrigin } = originLabel(req.url);
    // Passive data: URLs are self-contained and never depend on external hosts; omit them from the host list.
    if (decision.allowed && decision.reason === 'allowed-passive-data-url') continue;

    const key = `${decision.kind}|${origin}|${decision.allowed ? 'allow' : 'block'}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.count += 1;
      existing.resourceTypes.add(req.resourceType);
      if (reasonPriority(decision.reason) > reasonPriority(existing.reason)) {
        existing.reason = decision.reason;
      }
      if (existing.examples.length < 3 && !existing.examples.includes(req.url)) {
        existing.examples.push(req.url);
      }
    } else {
      buckets.set(key, {
        origin,
        isHttpOrigin,
        kind: decision.kind,
        allowed: decision.allowed,
        reason: decision.reason,
        resourceTypes: new Set([req.resourceType]),
        count: 1,
        examples: [req.url],
      });
    }
  }

  const dependencies: OriginDependency[] = [...buckets.values()]
    .map((bucket) => ({
      origin: bucket.origin,
      isHttpOrigin: bucket.isHttpOrigin,
      kind: bucket.kind,
      allowed: bucket.allowed,
      reason: bucket.reason,
      resourceTypes: [...bucket.resourceTypes].sort(),
      count: bucket.count,
      examples: bucket.examples,
    }))
    .sort((a, b) => {
      if (a.allowed !== b.allowed) return a.allowed ? 1 : -1;
      if (a.kind !== b.kind) return a.kind === 'navigation' ? -1 : 1;
      return a.origin.localeCompare(b.origin);
    });

  return { startUrl: input.startUrl, finalUrl: input.finalUrl, dependencies };
}

import type { HttpMethod, ResourceType } from '@focuslock/policy-schema';
import type { CompiledPolicy, CompiledRule } from './compile';
import { matchOrigin, matchPath, matchQuery } from './matching';

export type RequestKind = 'navigation' | 'resource';

export interface RequestInfo {
  readonly url: string;
  readonly method: string;
  /** Electron's `details.resourceType`. */
  readonly resourceType: ResourceType;
  /** Request body contains a file upload. */
  readonly hasFileUpload?: boolean;
}

export type NetworkReason =
  | 'allowed-by-rule'
  | 'allowed-passive-data-url'
  | 'denied-by-rule'
  | 'no-matching-rule'
  | 'invalid-url'
  | 'scheme-not-allowed'
  | 'credentials-in-url'
  | 'upload-blocked';

export interface NetworkDecision {
  readonly allowed: boolean;
  readonly reason: NetworkReason;
  readonly kind: RequestKind;
  readonly ruleId?: string | undefined;
  /** Host of the evaluated URL, when parseable (for user-facing messages only). */
  readonly host: string | null;
}

/** `data:` URLs carry their own content; only passive types are accepted. */
const PASSIVE_DATA_TYPES: ReadonlySet<ResourceType> = new Set(['image', 'font', 'media', 'stylesheet']);

function decide(
  kind: RequestKind,
  host: string | null,
  allowed: boolean,
  reason: NetworkReason,
  ruleId?: string,
): NetworkDecision {
  return { allowed, reason, kind, host, ...(ruleId !== undefined ? { ruleId } : {}) };
}

function ruleMatches(rule: CompiledRule, url: URL, method: string, resourceType: ResourceType): boolean {
  if (!rule.methods.has(method as HttpMethod)) return false;
  if (!rule.resourceTypes.has(resourceType)) return false;
  if (!matchOrigin(rule.origin, url)) return false;
  if (rule.paths && !rule.paths.some((pattern) => matchPath(pattern, url.pathname))) return false;
  if (rule.query && !matchQuery(rule.query, url.searchParams)) return false;
  return true;
}

/**
 * Evaluates one request. Navigation (`mainFrame`) and resource requests are governed by
 * separate rule lists. Order of precedence is independent of rule order:
 *   1. structural rejections (bad URL, credentials, uploads, unsupported scheme)
 *   2. any matching deny rule
 *   3. any matching allow rule
 *   4. default deny
 */
export function evaluateRequest(policy: CompiledPolicy, request: RequestInfo): NetworkDecision {
  const kind: RequestKind = request.resourceType === 'mainFrame' ? 'navigation' : 'resource';

  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    return decide(kind, null, false, 'invalid-url');
  }

  const host = url.hostname || null;

  if (url.username !== '' || url.password !== '') return decide(kind, host, false, 'credentials-in-url');
  if (policy.blockUploads && request.hasFileUpload === true) return decide(kind, host, false, 'upload-blocked');

  // Map WebSocket schemes to their HTTP counterparts so rules can use one origin notation.
  let effective = url;
  if (url.protocol === 'ws:' || url.protocol === 'wss:') {
    if (request.resourceType !== 'webSocket') return decide(kind, host, false, 'scheme-not-allowed');
    effective = new URL(url.href.replace(/^ws/, 'http'));
  } else if (url.protocol === 'data:') {
    return PASSIVE_DATA_TYPES.has(request.resourceType)
      ? decide(kind, null, true, 'allowed-passive-data-url')
      : decide(kind, null, false, 'scheme-not-allowed');
  } else if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return decide(kind, host, false, 'scheme-not-allowed');
  } else if (request.resourceType === 'webSocket') {
    return decide(kind, host, false, 'scheme-not-allowed');
  }

  const method = request.method.toUpperCase();
  const rules = kind === 'navigation' ? policy.navigation : policy.resources;
  const matching = rules.filter((rule) => ruleMatches(rule, effective, method, request.resourceType));

  const deny = matching.find((rule) => rule.effect === 'deny');
  if (deny) return decide(kind, host, false, 'denied-by-rule', deny.id);

  const allow = matching.find((rule) => rule.effect === 'allow');
  if (allow) return decide(kind, host, true, 'allowed-by-rule', allow.id);

  return decide(kind, host, false, 'no-matching-rule');
}

/**
 * Re-validates a redirect hop. The target is evaluated exactly like a fresh request of the
 * same kind, so a redirect from an allowed page to a disallowed one is blocked and a redirect
 * can never widen what the original request was allowed to do.
 */
export function evaluateRedirect(policy: CompiledPolicy, original: RequestInfo, location: string): NetworkDecision {
  let target: string;
  try {
    target = new URL(location, original.url).href;
  } catch {
    return decide(original.resourceType === 'mainFrame' ? 'navigation' : 'resource', null, false, 'invalid-url');
  }
  return evaluateRequest(policy, { ...original, url: target });
}

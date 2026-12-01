import { describe, expect, it } from 'vitest';
import { PolicySchema, type Policy } from '@focuslock/policy-schema';
import { compilePolicy, evaluateRedirect, evaluateRequest, type RequestInfo } from '../src';

function policy(network: unknown): ReturnType<typeof compilePolicy> {
  const parsed: Policy = PolicySchema.parse({ defaultAction: 'deny', network });
  return compilePolicy(parsed);
}

const wikipedia = policy({
  navigation: [{ id: 'wiki', origin: 'https://de.wikipedia.org', paths: ['/wiki/*'] }],
  resources: [{ origin: 'https://de.wikipedia.org' }, { origin: 'https://upload.wikimedia.org' }],
});

const nav = (url: string, extra: Partial<RequestInfo> = {}): RequestInfo => ({ url, method: 'GET', resourceType: 'mainFrame', ...extra });
const res = (url: string, resourceType: RequestInfo['resourceType'] = 'image', extra: Partial<RequestInfo> = {}): RequestInfo => ({ url, method: 'GET', resourceType, ...extra });

describe('default deny', () => {
  it('denies everything when no rules exist', () => {
    const empty = policy({});
    expect(evaluateRequest(empty, nav('https://de.wikipedia.org/wiki/X'))).toMatchObject({ allowed: false, reason: 'no-matching-rule' });
    expect(evaluateRequest(empty, res('https://de.wikipedia.org/a.png'))).toMatchObject({ allowed: false, reason: 'no-matching-rule' });
  });

  it('denies requests that match no rule', () => {
    expect(evaluateRequest(wikipedia, nav('https://example.com/'))).toMatchObject({ allowed: false, reason: 'no-matching-rule', host: 'example.com' });
  });
});

describe('navigation vs resource permissions', () => {
  it('allows navigating to an allowed article', () => {
    expect(evaluateRequest(wikipedia, nav('https://de.wikipedia.org/wiki/Industrialisierung'))).toMatchObject({ allowed: true, kind: 'navigation', ruleId: 'wiki' });
  });

  it('allows loading images from upload.wikimedia.org but not navigating there', () => {
    expect(evaluateRequest(wikipedia, res('https://upload.wikimedia.org/a.png'))).toMatchObject({ allowed: true, kind: 'resource' });
    expect(evaluateRequest(wikipedia, nav('https://upload.wikimedia.org/a.png'))).toMatchObject({ allowed: false, kind: 'navigation' });
  });

  it('a navigation rule does not grant resource access and vice versa', () => {
    const navOnly = policy({ navigation: [{ origin: 'https://a.test' }] });
    expect(evaluateRequest(navOnly, res('https://a.test/x.png')).allowed).toBe(false);
    const resOnly = policy({ resources: [{ origin: 'https://a.test' }] });
    expect(evaluateRequest(resOnly, nav('https://a.test/')).allowed).toBe(false);
  });

  it('restricts navigation by path', () => {
    expect(evaluateRequest(wikipedia, nav('https://de.wikipedia.org/w/index.php?title=X')).allowed).toBe(false);
    expect(evaluateRequest(wikipedia, nav('https://de.wikipedia.org/')).allowed).toBe(false);
    expect(evaluateRequest(wikipedia, nav('https://de.wikipedia.org/wiki/')).allowed).toBe(false); // "*" needs a non-empty segment
    expect(evaluateRequest(wikipedia, nav('https://de.wikipedia.org/wiki/A/B')).allowed).toBe(false); // "*" is exactly one segment
  });
});

describe('origin matching (no prefix tricks)', () => {
  const exact = policy({ navigation: [{ origin: 'https://wikipedia.org' }] });
  const wild = policy({ navigation: [{ origin: 'https://*.wikipedia.org' }] });

  it.each([
    'https://wikipedia.org.evil.test/',
    'https://evilwikipedia.org/',
    'https://wikipedia.org@evil.test/',
    'https://evil.test/wikipedia.org',
    'https://de.wikipedia.org/',
    'http://wikipedia.org/',
    'https://wikipedia.org:8443/',
    'https://wikipedia.org./',
    'https://WIKIPEDIA.org.evil.test/',
  ])('exact origin rejects %s', (url) => {
    expect(evaluateRequest(exact, nav(url)).allowed).toBe(false);
  });

  it.each(['https://wikipedia.org/', 'https://WIKIPEDIA.ORG/', 'https://wikipedia.org:443/', 'https://wikipedia.org/x?y=1#z'])(
    'exact origin accepts %s',
    (url) => {
      expect(evaluateRequest(exact, nav(url)).allowed).toBe(true);
    },
  );

  it.each(['https://de.wikipedia.org/', 'https://a.b.wikipedia.org/'])('wildcard accepts %s', (url) => {
    expect(evaluateRequest(wild, nav(url)).allowed).toBe(true);
  });

  it.each([
    'https://wikipedia.org/',
    'https://evilwikipedia.org/',
    'https://de.wikipedia.org.evil.test/',
    'https://x-wikipedia.org/',
    'https://de.wikipedia.org:8443/',
    'http://de.wikipedia.org/',
  ])('wildcard rejects %s', (url) => {
    expect(evaluateRequest(wild, nav(url)).allowed).toBe(false);
  });

  it('matches IDN hosts via their canonical (punycode) form', () => {
    const idn = policy({ navigation: [{ origin: 'https://zürich.example' }] });
    expect(evaluateRequest(idn, nav('https://xn--zrich-kva.example/')).allowed).toBe(true);
    expect(evaluateRequest(idn, nav('https://zürich.example/')).allowed).toBe(true);
  });

  it('canonicalises numeric IP spellings before matching', () => {
    const local = policy({ navigation: [{ origin: 'http://127.0.0.1:3000' }] });
    expect(evaluateRequest(local, nav('http://127.0.0.1:3000/')).allowed).toBe(true);
    expect(evaluateRequest(local, nav('http://0x7f.1:3000/')).allowed).toBe(true); // the same address, canonicalised
    expect(evaluateRequest(local, nav('http://127.0.0.2:3000/')).allowed).toBe(false);
    expect(evaluateRequest(local, nav('http://127.0.0.1:3001/')).allowed).toBe(false);
  });

  it('rejects credentials in URLs even if the origin is allowed', () => {
    expect(evaluateRequest(exact, nav('https://user:pw@wikipedia.org/'))).toMatchObject({ allowed: false, reason: 'credentials-in-url' });
  });
});

describe('path matching', () => {
  const rules = policy({
    navigation: [
      { origin: 'https://a.test', paths: ['/wiki/**'], id: 'multi' },
      { origin: 'https://b.test', paths: ['/exact', '/other/*'], id: 'b' },
    ],
  });

  it('`**` accepts zero or more segments but only below the prefix', () => {
    expect(evaluateRequest(rules, nav('https://a.test/wiki')).allowed).toBe(true);
    expect(evaluateRequest(rules, nav('https://a.test/wiki/')).allowed).toBe(true);
    expect(evaluateRequest(rules, nav('https://a.test/wiki/A/B/C')).allowed).toBe(true);
    expect(evaluateRequest(rules, nav('https://a.test/wikipedia/A')).allowed).toBe(false);
    expect(evaluateRequest(rules, nav('https://a.test/')).allowed).toBe(false);
  });

  it('exact paths do not act as prefixes', () => {
    expect(evaluateRequest(rules, nav('https://b.test/exact')).allowed).toBe(true);
    expect(evaluateRequest(rules, nav('https://b.test/exact/more')).allowed).toBe(false);
    expect(evaluateRequest(rules, nav('https://b.test/exactly')).allowed).toBe(false);
  });

  it('cannot be escaped with dot segments, encoded dots or encoded slashes', () => {
    expect(evaluateRequest(rules, nav('https://b.test/other/../secret')).allowed).toBe(false); // resolves to /secret
    expect(evaluateRequest(rules, nav('https://b.test/other/%2e%2e/secret')).allowed).toBe(false);
    expect(evaluateRequest(rules, nav('https://b.test/other/%2E%2E%2Fsecret')).allowed).toBe(true); // one opaque segment, stays under /other
    expect(evaluateRequest(rules, nav('https://a.test/wiki/../admin')).allowed).toBe(false);
  });

  it('compares percent-encoding canonically', () => {
    const encoded = policy({ navigation: [{ origin: 'https://a.test', paths: ['/wiki/Zürich'] }] });
    expect(evaluateRequest(encoded, nav('https://a.test/wiki/Z%C3%BCrich')).allowed).toBe(true);
    expect(evaluateRequest(encoded, nav('https://a.test/wiki/Z%c3%bcrich')).allowed).toBe(true);
    expect(evaluateRequest(encoded, nav('https://a.test/wiki/Zurich')).allowed).toBe(false);
    const plain = policy({ navigation: [{ origin: 'https://a.test', paths: ['/wiki/Abc'] }] });
    expect(evaluateRequest(plain, nav('https://a.test/wiki/%41bc')).allowed).toBe(true); // %41 === "A"
  });

  it('is case-sensitive for paths', () => {
    expect(evaluateRequest(rules, nav('https://b.test/EXACT')).allowed).toBe(false);
  });
});

describe('query parameters', () => {
  const rules = policy({
    navigation: [{ origin: 'https://a.test', paths: ['/search'], query: { q: '*', lang: ['de', 'en'], page: '1' } }],
  });

  it('accepts listed parameters with permitted values', () => {
    expect(evaluateRequest(rules, nav('https://a.test/search')).allowed).toBe(true);
    expect(evaluateRequest(rules, nav('https://a.test/search?q=anything&lang=de')).allowed).toBe(true);
  });

  it('rejects unknown parameters and disallowed values', () => {
    expect(evaluateRequest(rules, nav('https://a.test/search?q=x&admin=1')).allowed).toBe(false);
    expect(evaluateRequest(rules, nav('https://a.test/search?lang=fr')).allowed).toBe(false);
    expect(evaluateRequest(rules, nav('https://a.test/search?page=1&page=2')).allowed).toBe(false);
  });

  it('an empty query rule only accepts URLs without query', () => {
    const none = policy({ navigation: [{ origin: 'https://a.test', query: {} }] });
    expect(evaluateRequest(none, nav('https://a.test/x')).allowed).toBe(true);
    expect(evaluateRequest(none, nav('https://a.test/x?y=1')).allowed).toBe(false);
  });

  it('omitting query accepts any query', () => {
    const any = policy({ navigation: [{ origin: 'https://a.test' }] });
    expect(evaluateRequest(any, nav('https://a.test/x?y=1&z=2')).allowed).toBe(true);
  });
});

describe('http methods', () => {
  it('navigation allows only GET/HEAD by default', () => {
    expect(evaluateRequest(wikipedia, nav('https://de.wikipedia.org/wiki/X', { method: 'POST' }))).toMatchObject({ allowed: false });
    expect(evaluateRequest(wikipedia, nav('https://de.wikipedia.org/wiki/X', { method: 'head' })).allowed).toBe(true);
  });

  it('resources allow GET/HEAD/OPTIONS by default, POST needs opt-in', () => {
    expect(evaluateRequest(wikipedia, res('https://de.wikipedia.org/api', 'xhr', { method: 'POST' })).allowed).toBe(false);
    const withPost = policy({ resources: [{ origin: 'https://a.test', methods: ['GET', 'POST'] }] });
    expect(evaluateRequest(withPost, res('https://a.test/api', 'xhr', { method: 'POST' })).allowed).toBe(true);
    expect(evaluateRequest(withPost, res('https://a.test/api', 'xhr', { method: 'DELETE' })).allowed).toBe(false);
  });
});

describe('resource types', () => {
  it('opens only conservative types by default', () => {
    for (const type of ['image', 'stylesheet', 'font', 'media', 'script', 'xhr', 'other'] as const) {
      expect(evaluateRequest(wikipedia, res('https://de.wikipedia.org/x', type)).allowed, type).toBe(true);
    }
    for (const type of ['subFrame', 'webSocket', 'object', 'ping', 'cspReport'] as const) {
      expect(evaluateRequest(wikipedia, res('https://de.wikipedia.org/x', type)).allowed, type).toBe(false);
    }
  });

  it('allows embedded frames only when listed', () => {
    const frames = policy({ resources: [{ origin: 'https://embed.test', resourceTypes: ['subFrame'] }] });
    expect(evaluateRequest(frames, res('https://embed.test/v', 'subFrame')).allowed).toBe(true);
    expect(evaluateRequest(frames, res('https://embed.test/v', 'image')).allowed).toBe(false);
  });
});

describe('WebSockets', () => {
  const ws = policy({ resources: [{ origin: 'https://sock.test', resourceTypes: ['webSocket'] }] });

  it('accepts wss/ws only for webSocket requests matching an https/http origin rule', () => {
    expect(evaluateRequest(ws, res('wss://sock.test/live', 'webSocket')).allowed).toBe(true);
    expect(evaluateRequest(ws, res('ws://sock.test/live', 'webSocket')).allowed).toBe(false); // scheme mismatch
    expect(evaluateRequest(ws, res('wss://other.test/live', 'webSocket')).allowed).toBe(false);
  });

  it('rejects ws schemes for other resource types and https for webSocket type', () => {
    expect(evaluateRequest(ws, res('wss://sock.test/live', 'xhr'))).toMatchObject({ allowed: false, reason: 'scheme-not-allowed' });
    expect(evaluateRequest(ws, res('https://sock.test/live', 'webSocket'))).toMatchObject({ allowed: false, reason: 'scheme-not-allowed' });
  });

  it('denies WebSockets by default even on allowed origins', () => {
    expect(evaluateRequest(wikipedia, res('wss://de.wikipedia.org/x', 'webSocket')).allowed).toBe(false);
  });
});

describe('unsupported and dangerous schemes', () => {
  it.each([
    'file:///etc/passwd',
    'javascript:alert(1)',
    'ftp://de.wikipedia.org/',
    'mailto:a@b.test',
    'blob:https://de.wikipedia.org/0000',
    'about:blank',
    'chrome://gpu',
    'devtools://devtools/bundled/x.html',
    'filesystem:https://de.wikipedia.org/temporary/x',
    'view-source:https://de.wikipedia.org/wiki/X',
    'vscode://open',
    'itms-services://?action=download',
  ])('denies navigation and resources for %s', (url) => {
    expect(evaluateRequest(wikipedia, nav(url)).allowed).toBe(false);
    expect(evaluateRequest(wikipedia, res(url)).allowed).toBe(false);
  });

  it('allows passive data: URLs only for passive resource types', () => {
    const url = 'data:image/png;base64,AAAA';
    expect(evaluateRequest(wikipedia, res(url, 'image'))).toMatchObject({ allowed: true, reason: 'allowed-passive-data-url' });
    expect(evaluateRequest(wikipedia, res(url, 'font')).allowed).toBe(true);
    expect(evaluateRequest(wikipedia, res(url, 'script')).allowed).toBe(false);
    expect(evaluateRequest(wikipedia, res(url, 'subFrame')).allowed).toBe(false);
    expect(evaluateRequest(wikipedia, nav('data:text/html,<script>alert(1)</script>')).allowed).toBe(false);
  });

  it('denies unparsable URLs', () => {
    expect(evaluateRequest(wikipedia, nav('not a url'))).toMatchObject({ allowed: false, reason: 'invalid-url', host: null });
    expect(evaluateRequest(wikipedia, nav(''))).toMatchObject({ allowed: false, reason: 'invalid-url' });
  });
});

describe('uploads', () => {
  it('blocks file uploads even on fully allowed resources', () => {
    const allowed = policy({ resources: [{ origin: 'https://a.test', methods: ['POST'] }] });
    expect(evaluateRequest(allowed, res('https://a.test/up', 'xhr', { method: 'POST', hasFileUpload: true }))).toMatchObject({ allowed: false, reason: 'upload-blocked' });
    expect(evaluateRequest(allowed, res('https://a.test/up', 'xhr', { method: 'POST' })).allowed).toBe(true);
  });
});

describe('rule precedence', () => {
  const rules = policy({
    navigation: [
      { id: 'allow-all', origin: 'https://a.test' },
      { id: 'deny-admin', effect: 'deny', origin: 'https://a.test', paths: ['/admin/**'] },
    ],
  });

  it('deny beats allow', () => {
    expect(evaluateRequest(rules, nav('https://a.test/admin/x'))).toMatchObject({ allowed: false, reason: 'denied-by-rule', ruleId: 'deny-admin' });
    expect(evaluateRequest(rules, nav('https://a.test/public'))).toMatchObject({ allowed: true, ruleId: 'allow-all' });
  });

  it('is independent of rule order', () => {
    const reversed = policy({
      navigation: [
        { id: 'deny-admin', effect: 'deny', origin: 'https://a.test', paths: ['/admin/**'] },
        { id: 'allow-all', origin: 'https://a.test' },
      ],
    });
    for (const url of ['https://a.test/admin/x', 'https://a.test/public', 'https://a.test/admin']) {
      expect(evaluateRequest(reversed, nav(url)).allowed).toBe(evaluateRequest(rules, nav(url)).allowed);
    }
  });

  it('a deny rule without explicit methods/resource types covers all of them', () => {
    const p = policy({
      resources: [
        { origin: 'https://a.test', resourceTypes: ['image', 'subFrame'], methods: ['GET', 'POST'] },
        { effect: 'deny', origin: 'https://a.test', paths: ['/ads/**'] },
      ],
    });
    expect(evaluateRequest(p, res('https://a.test/ads/x', 'subFrame')).allowed).toBe(false);
    expect(evaluateRequest(p, res('https://a.test/ads/x', 'image', { method: 'POST' })).allowed).toBe(false);
    expect(evaluateRequest(p, res('https://a.test/ok', 'subFrame')).allowed).toBe(true);
  });

  it('a deny rule can be narrowed to specific resource types', () => {
    const p = policy({
      resources: [{ origin: 'https://a.test' }, { effect: 'deny', origin: 'https://a.test', resourceTypes: ['script'] }],
    });
    expect(evaluateRequest(p, res('https://a.test/x.js', 'script')).allowed).toBe(false);
    expect(evaluateRequest(p, res('https://a.test/x.png', 'image')).allowed).toBe(true);
  });
});

describe('redirects', () => {
  it('blocks a redirect from an allowed page to a disallowed host', () => {
    const original = nav('https://de.wikipedia.org/wiki/X');
    expect(evaluateRedirect(wikipedia, original, 'https://evil.test/')).toMatchObject({ allowed: false, kind: 'navigation' });
  });

  it('allows a redirect inside the allow-list', () => {
    const original = nav('https://de.wikipedia.org/wiki/X');
    expect(evaluateRedirect(wikipedia, original, 'https://de.wikipedia.org/wiki/Y').allowed).toBe(true);
  });

  it('resolves relative redirect targets against the request URL', () => {
    const original = nav('https://de.wikipedia.org/wiki/X');
    expect(evaluateRedirect(wikipedia, original, '/wiki/Z').allowed).toBe(true);
    expect(evaluateRedirect(wikipedia, original, '/w/index.php').allowed).toBe(false);
    expect(evaluateRedirect(wikipedia, original, '//evil.test/wiki/Z').allowed).toBe(false);
  });

  it('keeps the request kind: a redirected resource is checked as resource', () => {
    const original = res('https://de.wikipedia.org/a.png');
    expect(evaluateRedirect(wikipedia, original, 'https://upload.wikimedia.org/b.png').allowed).toBe(true);
    expect(evaluateRedirect(wikipedia, original, 'https://evil.test/b.png').allowed).toBe(false);
  });

  it('blocks redirects to non-http schemes and unparsable locations', () => {
    const original = nav('https://de.wikipedia.org/wiki/X');
    expect(evaluateRedirect(wikipedia, original, 'file:///etc/passwd').allowed).toBe(false);
    expect(evaluateRedirect(wikipedia, original, 'javascript:alert(1)').allowed).toBe(false);
    expect(evaluateRedirect(wikipedia, original, 'http://[').allowed).toBe(false);
  });

  it('does not let a redirect escape a path restriction via traversal', () => {
    const original = nav('https://de.wikipedia.org/wiki/X');
    expect(evaluateRedirect(wikipedia, original, '/wiki/../w/index.php').allowed).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { parseOriginPattern, parsePathPattern } from '../src';

describe('parseOriginPattern', () => {
  it('parses exact origins with default ports', () => {
    expect(parseOriginPattern('https://de.wikipedia.org')).toEqual({ scheme: 'https', host: 'de.wikipedia.org', subdomains: false, port: 443 });
    expect(parseOriginPattern('http://example.com')).toMatchObject({ scheme: 'http', port: 80 });
  });

  it('parses explicit ports and normalises the host', () => {
    expect(parseOriginPattern('http://127.0.0.1:8080')).toMatchObject({ host: '127.0.0.1', port: 8080 });
    expect(parseOriginPattern('HTTPS://DE.Wikipedia.ORG')).toMatchObject({ host: 'de.wikipedia.org' });
    expect(parseOriginPattern('https://example.com:443')).toMatchObject({ port: 443 });
  });

  it('parses wildcard subdomains', () => {
    expect(parseOriginPattern('https://*.wikipedia.org')).toMatchObject({ host: 'wikipedia.org', subdomains: true });
  });

  it.each([
    ['empty', ''],
    ['no scheme', 'wikipedia.org'],
    ['other scheme', 'ftp://example.com'],
    ['javascript scheme', 'javascript://example.com'],
    ['path', 'https://example.com/wiki'],
    ['trailing slash is a path', 'https://example.com/'],
    ['query', 'https://example.com?x=1'],
    ['fragment', 'https://example.com#x'],
    ['credentials', 'https://user:pw@example.com'],
    ['trailing dot', 'https://example.com.'],
    ['wildcard tld', 'https://*.org'],
    ['wildcard on ip', 'https://*.127.0.0.1'],
    ['partial wildcard', 'https://wiki*.org'],
    ['bare star host', 'https://*'],
    ['whitespace', 'https://exa mple.com'],
    ['backslash', 'https://example.com\\@evil.test'],
    ['invalid port', 'https://example.com:99999'],
  ])('rejects %s', (_label, value) => {
    expect(parseOriginPattern(value)).toBeNull();
  });
});

describe('parsePathPattern', () => {
  it('parses exact, single-segment wildcard and multi-segment wildcard', () => {
    expect(parsePathPattern('/wiki/Industrialisierung')).toEqual({
      segments: [{ kind: 'literal', value: 'wiki' }, { kind: 'literal', value: 'Industrialisierung' }],
      multi: false,
    });
    expect(parsePathPattern('/wiki/*')?.segments[1]).toEqual({ kind: 'any' });
    expect(parsePathPattern('/wiki/**')).toMatchObject({ multi: true });
    expect(parsePathPattern('/')).toEqual({ segments: [{ kind: 'literal', value: '' }], multi: false });
  });

  it('canonicalises literal segments like the URL parser', () => {
    expect(parsePathPattern('/wiki/Zürich')?.segments[1]).toEqual({ kind: 'literal', value: 'Z%C3%BCrich' });
  });

  it.each([
    ['relative', 'wiki'],
    ['query', '/wiki?x=1'],
    ['fragment', '/wiki#x'],
    ['partial wildcard', '/wiki/Ind*'],
    ['multi not last', '/**/wiki'],
    ['double slash', '/wiki//x'],
    ['dot segment', '/wiki/../admin'],
    ['encoded dot segment', '/wiki/%2e%2e/admin'],
    ['backslash', '/wiki\\x'],
    ['whitespace', '/wi ki'],
  ])('rejects %s', (_label, value) => {
    expect(parsePathPattern(value)).toBeNull();
  });
});

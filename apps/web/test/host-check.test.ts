import { PolicySchema } from '@focuslock/policy-schema';
import { describe, expect, it } from 'vitest';
import { isPrivateOrReservedIp, probePanelDependencies } from '../src/lib/builder/host-check';
import { emptyModel, withOriginAllowed } from '../src/lib/builder/model';

describe('isPrivateOrReservedIp', () => {
  it('blocks private, loopback, link-local, metadata, and IPv4-mapped IPv6 addresses', () => {
    for (const ip of [
      '127.0.0.1',
      '127.255.0.1',
      '10.0.0.1',
      '172.16.0.1',
      '172.31.255.254',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '224.0.0.1',
      '::1',
      '::',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
      '::ffff:7f00:1',
      'fc00::1',
      'fd12:3456::1',
      'fe80::1',
      'ff02::1',
    ]) {
      expect(isPrivateOrReservedIp(ip), ip).toBe(true);
    }
  });

  it('allows public IPv4 and IPv6 addresses', () => {
    for (const ip of ['93.184.216.34', '1.1.1.1', '8.8.8.8', '185.15.59.224', '2606:2800:220:1:248:1893:25c8:1946']) {
      expect(isPrivateOrReservedIp(ip), ip).toBe(false);
    }
  });

  it('permits loopback only when allowLoopback is enabled, while still blocking metadata IPs', () => {
    expect(isPrivateOrReservedIp('127.0.0.1', { allowLoopback: true })).toBe(false);
    expect(isPrivateOrReservedIp('::1', { allowLoopback: true })).toBe(false);
    expect(isPrivateOrReservedIp('169.254.169.254', { allowLoopback: true })).toBe(true);
    expect(isPrivateOrReservedIp('10.0.0.5', { allowLoopback: true })).toBe(true);
  });
});

describe('probePanelDependencies', () => {
  const basePolicy = PolicySchema.parse({
    defaultAction: 'deny',
    network: {
      navigation: [{ effect: 'allow', origin: 'https://source.example.org' }],
      resources: [{ effect: 'allow', origin: 'https://source.example.org' }],
    },
  });

  it('rejects private DNS targets before making any network call', async () => {
    let called = false;
    const result = await probePanelDependencies(
      { id: 'research', title: 'Quelle', url: 'https://internal.example.org/page' },
      basePolicy,
      {
        lookup: async () => [{ address: '169.254.169.254' }],
        fetch: async () => {
          called = true;
          return new Response('');
        },
      },
    );
    expect(called).toBe(false);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('Lokale und interne');
  });

  it('re-validates redirects and reports blocked redirect and subresource hosts', async () => {
    const responses = new Map<string, Response>([
      [
        'https://source.example.org/start',
        new Response(null, { status: 302, headers: { location: 'https://www.source.example.org/article' } }),
      ],
      [
        'https://www.source.example.org/article',
        new Response(
          '<html><head><link rel="stylesheet" href="https://cdn.example.org/site.css"></head><body><img src="https://source.example.org/ok.png"><img src="https://img.example.org/pic.jpg"></body></html>',
          { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } },
        ),
      ],
    ]);

    const result = await probePanelDependencies(
      { id: 'research', title: 'Quelle', url: 'https://source.example.org/start' },
      basePolicy,
      {
        lookup: async () => [{ address: '93.184.216.34' }],
        fetch: async (input) => {
          const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
          const res = responses.get(url);
          if (!res) throw new Error(`Unexpected URL: ${url}`);
          return res;
        },
      },
    );

    expect(result.ok).toBe(true);
    expect(result.status).toBe(200);
    expect(result.finalUrl).toBe('https://www.source.example.org/article');
    expect(result.dependencies.map((d) => [d.kind, d.origin, d.allowed])).toEqual([
      ['navigation', 'https://www.source.example.org', false],
      ['resource', 'https://cdn.example.org', false],
      ['resource', 'https://img.example.org', false],
      ['resource', 'https://source.example.org', true],
    ]);
  });

  it('blocks a redirect that points to a private IP', async () => {
    const result = await probePanelDependencies(
      { id: 'research', title: 'Quelle', url: 'https://source.example.org/start' },
      basePolicy,
      {
        lookup: async (hostname) => [{ address: hostname === 'source.example.org' ? '93.184.216.34' : '127.0.0.1' }],
        fetch: async () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1:8080/secret' } }),
      },
    );
    expect(result.ok).toBe(false);
    expect(result.error).toContain('Lokale und interne');
  });
});

describe('withOriginAllowed', () => {
  it('adds navigation or resource rules idempotently', () => {
    const model = emptyModel();
    const withNav = withOriginAllowed(model, 'navigation', 'https://www.example.org');
    expect(withNav.navigation).toHaveLength(1);
    expect(withOriginAllowed(withNav, 'navigation', 'https://www.example.org')).toBe(withNav);

    const withRes = withOriginAllowed(withNav, 'resource', 'https://cdn.example.org');
    expect(withRes.resources).toHaveLength(1);
    expect(withOriginAllowed(withRes, 'resource', 'https://cdn.example.org')).toBe(withRes);
  });
});

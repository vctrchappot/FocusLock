import { describe, expect, it } from 'vitest';
import { buildPublicClientConfig, formatPublicClientConfig } from '../src/lib/client-config';

const VALID_PUBLIC_KEY = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';
const ANON_JWT = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role: 'anon' })).toString('base64url')}.signature`;
const SERVICE_ROLE_JWT = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url')}.signature`;
const PUBLISHABLE_KEY = 'sb_publishable_example_public_key_123456';

describe('buildPublicClientConfig', () => {
  it('builds a valid HTTPS configuration with a publishable key', () => {
    const config = buildPublicClientConfig({
      url: 'https://school.supabase.co',
      anonKey: PUBLISHABLE_KEY,
      keyId: 'school-2026',
      publicKey: VALID_PUBLIC_KEY,
    });
    expect(config).toEqual({
      backend: { url: 'https://school.supabase.co', anonKey: PUBLISHABLE_KEY },
      trustedKeys: [{ keyId: 'school-2026', publicKey: VALID_PUBLIC_KEY }],
    });
    if (!config) throw new Error('Expected a valid client configuration');
    expect(JSON.parse(formatPublicClientConfig(config))).toEqual(config);
  });

  it('allows loopback HTTP with a legacy anon JWT for local development', () => {
    const config = buildPublicClientConfig({
      url: 'http://127.0.0.1:54321',
      anonKey: ANON_JWT,
      keyId: 'local-1',
      publicKey: VALID_PUBLIC_KEY,
    });
    expect(config?.backend.url).toBe('http://127.0.0.1:54321');
  });

  it('rejects a service_role JWT', () => {
    expect(buildPublicClientConfig({
      url: 'https://school.supabase.co',
      anonKey: SERVICE_ROLE_JWT,
      keyId: 'school-2026',
      publicKey: VALID_PUBLIC_KEY,
    })).toBeNull();
  });

  it('rejects non-loopback HTTP URLs', () => {
    expect(buildPublicClientConfig({
      url: 'http://school.supabase.co',
      anonKey: PUBLISHABLE_KEY,
      keyId: 'school-2026',
      publicKey: VALID_PUBLIC_KEY,
    })).toBeNull();
  });

  it('rejects URLs containing embedded credentials', () => {
    expect(buildPublicClientConfig({
      url: 'https://user:pass@school.supabase.co',
      anonKey: PUBLISHABLE_KEY,
      keyId: 'school-2026',
      publicKey: VALID_PUBLIC_KEY,
    })).toBeNull();
  });

  it('rejects malformed public keys', () => {
    expect(buildPublicClientConfig({
      url: 'https://school.supabase.co',
      anonKey: PUBLISHABLE_KEY,
      keyId: 'school-2026',
      publicKey: 'not-a-valid-ed25519-key',
    })).toBeNull();
  });
});

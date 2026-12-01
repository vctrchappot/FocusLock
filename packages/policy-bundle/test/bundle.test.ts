import { beforeAll, describe, expect, it } from 'vitest';
import { canonicalize, derivePublicKey, generateKeyPair, payloadSha256, signBundle, verifyBundle, type BundlePayload, type GeneratedKeyPair } from '../src';

const WORKSPACE_ID = '3f1c0f6e-6f2e-4c53-9d0a-0a4b1f4d2b11';
const payload = (overrides: Partial<BundlePayload> = {}): BundlePayload => ({
  workspaceId: WORKSPACE_ID,
  version: 1,
  issuedAt: '2026-01-01T10:00:00.000Z',
  config: { id: WORKSPACE_ID, name: 'Industrialisierung', session: { minutes: 45 }, panels: [{ id: 'a' }, { id: 'b' }] },
  ...overrides,
});

let key: GeneratedKeyPair;
let other: GeneratedKeyPair;
beforeAll(async () => {
  key = await generateKeyPair('k1');
  other = await generateKeyPair('k2');
});

const trust = (...pairs: GeneratedKeyPair[]) => pairs.map((p) => ({ keyId: p.keyId, publicKey: p.publicKey }));

describe('canonicalize', () => {
  it('is independent of key order and whitespace', () => {
    expect(canonicalize({ b: 1, a: { d: [1, 2], c: null } })).toBe('{"a":{"c":null,"d":[1,2]},"b":1}');
    expect(canonicalize({ a: 1, b: 2 })).toBe(canonicalize({ b: 2, a: 1 }));
  });

  it('keeps array order and escapes strings', () => {
    expect(canonicalize([2, 1, 'a"b\n'])).toBe('[2,1,"a\\"b\\n"]');
  });

  it('rejects values that cannot be represented unambiguously', () => {
    const cases: Record<string, unknown> = { undefined: undefined, NaN, Infinity, bigint: 10n, function: () => 1, date: new Date(), map: new Map(), 'undefined member': { a: undefined }, symbol: Symbol('x') };
    for (const [label, bad] of Object.entries(cases)) {
      expect(() => canonicalize(bad), label).toThrow(TypeError);
    }
  });

  it('rejects pathological nesting', () => {
    let deep: unknown = 1;
    for (let i = 0; i < 100; i += 1) deep = [deep];
    expect(() => canonicalize(deep)).toThrow(/too deep/);
  });
});

describe('derivePublicKey', () => {
  it('returns the public key that belongs to a private key', async () => {
    expect(await derivePublicKey(key.privateKey)).toBe(key.publicKey);
    expect(await derivePublicKey(other.privateKey)).toBe(other.publicKey);
  });

  it('rejects garbage', async () => {
    await expect(derivePublicKey('%%%')).rejects.toThrow();
    await expect(derivePublicKey('AAAA')).rejects.toThrow();
  });
});

describe('sign and verify', () => {
  it('accepts an untouched bundle from a trusted key', async () => {
    const { bundle: signed } = await signBundle(payload(), key);
    const result = await verifyBundle(JSON.parse(JSON.stringify(signed)), trust(key));
    expect(result).toMatchObject({ ok: true, keyId: 'k1', payload: { version: 1 } });
  });

  it('survives a JSON round trip that reorders keys (what the database does with jsonb)', async () => {
    const { bundle: signed } = await signBundle(payload(), key);
    const reordered = { keyId: signed.keyId, signature: signed.signature, payload: { config: Object.fromEntries(Object.entries(signed.payload.config).reverse()), issuedAt: signed.payload.issuedAt, version: signed.payload.version, workspaceId: signed.payload.workspaceId } };
    expect((await verifyBundle(reordered, trust(key))).ok).toBe(true);
  });

  it('produces a stable hash that matches the signed content', async () => {
    const { payloadSha256: hash } = await signBundle(payload(), key);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(await payloadSha256(payload())).toBe(hash);
    expect(await payloadSha256(payload({ version: 2 }))).not.toBe(hash);
  });

  it('detects any change to the signed content', async () => {
    const { bundle: signed } = await signBundle(payload(), key);
    const tampered: Array<[string, unknown]> = [
      ['config value', { ...signed, payload: { ...signed.payload, config: { ...signed.payload.config, session: { minutes: 450 } } } }],
      ['added config key', { ...signed, payload: { ...signed.payload, config: { ...signed.payload.config, extra: true } } }],
      ['removed config key', { ...signed, payload: { ...signed.payload, config: { id: WORKSPACE_ID } } }],
      ['version', { ...signed, payload: { ...signed.payload, version: 2 } }],
      ['issuedAt', { ...signed, payload: { ...signed.payload, issuedAt: '2026-01-02T10:00:00.000Z' } }],
      ['array order', { ...signed, payload: { ...signed.payload, config: { ...signed.payload.config, panels: [{ id: 'b' }, { id: 'a' }] } } }],
    ];
    for (const [label, bundle] of tampered) {
      expect(await verifyBundle(bundle, trust(key)), label).toEqual({ ok: false, reason: 'bad_signature' });
    }
  });

  it('rejects a bundle moved to another workspace', async () => {
    const { bundle: signed } = await signBundle(payload(), key);
    const moved = '11111111-1111-4111-8111-111111111111';
    const result = await verifyBundle({ ...signed, payload: { ...signed.payload, workspaceId: moved, config: { ...signed.payload.config, id: moved } } }, trust(key));
    expect(result).toEqual({ ok: false, reason: 'bad_signature' });
  });

  it('rejects a payload whose config id differs from its workspace id, even when validly signed', async () => {
    const { bundle: signed } = await signBundle(payload({ config: { id: 'something-else' } }), key);
    expect(await verifyBundle(signed, trust(key))).toEqual({ ok: false, reason: 'malformed' });
  });

  it('rejects signatures from another key, and a key id that claims to be someone else', async () => {
    const { bundle: signed } = await signBundle(payload(), other);
    expect(await verifyBundle(signed, trust(key))).toEqual({ ok: false, reason: 'unknown_key' });
    expect(await verifyBundle({ ...signed, keyId: 'k1' }, trust(key))).toEqual({ ok: false, reason: 'bad_signature' });
  });

  it('supports key rotation by trusting several keys', async () => {
    const { bundle: oldBundle } = await signBundle(payload(), key);
    const { bundle: newBundle } = await signBundle(payload({ version: 2 }), other);
    const trusted = trust(key, other);
    expect((await verifyBundle(oldBundle, trusted)).ok).toBe(true);
    expect((await verifyBundle(newBundle, trusted)).ok).toBe(true);
    expect((await verifyBundle(oldBundle, trust(other))).ok).toBe(false); // retired key no longer trusted
  });

  it('is domain separated: a signature over the bare canonical JSON is not accepted', async () => {
    const raw = Buffer.from(key.privateKey, 'base64');
    const privateKey = await crypto.subtle.importKey('pkcs8', raw, 'Ed25519', false, ['sign']);
    const bare = await crypto.subtle.sign('Ed25519', privateKey, new TextEncoder().encode(canonicalize(payload())));
    const forged = { payload: payload(), keyId: 'k1', signature: Buffer.from(bare).toString('base64') };
    expect(await verifyBundle(forged, trust(key))).toEqual({ ok: false, reason: 'bad_signature' });
  });

  it('never throws on garbage and reports malformed input', async () => {
    const { bundle: signed } = await signBundle(payload(), key);
    const garbage: unknown[] = [
      null,
      undefined,
      42,
      'bundle',
      [],
      {},
      { payload: {}, signature: '', keyId: '' },
      { ...signed, signature: 'A'.repeat(88) },
      { ...signed, signature: signed.signature.slice(0, -4) },
      { ...signed, signature: `${signed.signature.slice(0, 10)}!${signed.signature.slice(11)}` },
      { ...signed, extra: 'field' },
      { ...signed, payload: { ...signed.payload, version: 0 } },
      { ...signed, payload: { ...signed.payload, version: 1.5 } },
      { ...signed, payload: { ...signed.payload, workspaceId: 'nope' } },
    ];
    for (const input of garbage) {
      const result = await verifyBundle(input, trust(key));
      expect(result.ok, JSON.stringify(input)).toBe(false);
    }
  });

  it('rejects everything when no key is trusted', async () => {
    const { bundle: signed } = await signBundle(payload(), key);
    expect(await verifyBundle(signed, [])).toEqual({ ok: false, reason: 'unknown_key' });
  });

  it('fails closed on a corrupt trusted key', async () => {
    const { bundle: signed } = await signBundle(payload(), key);
    expect(await verifyBundle(signed, [{ keyId: 'k1', publicKey: 'not base64!' }])).toEqual({ ok: false, reason: 'bad_signature' });
    expect(await verifyBundle(signed, [{ keyId: 'k1', publicKey: 'AAAA' }])).toEqual({ ok: false, reason: 'bad_signature' });
  });

  it('refuses to sign malformed payloads or with a malformed key', async () => {
    await expect(signBundle(payload({ version: 0 }), key)).rejects.toThrow();
    await expect(signBundle(payload(), { keyId: 'k1', privateKey: '%%%' })).rejects.toThrow();
  });
});

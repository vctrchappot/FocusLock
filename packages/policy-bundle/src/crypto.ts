import { canonicalize } from './canonical';
import { BundlePayloadSchema, SignedBundleSchema, type BundlePayload, type SignedBundle, type TrustedKey } from './bundle';

/** Domain separation: a signature made for bundles can never be valid for some other signed message. */
const DOMAIN = 'focuslock-bundle-v1\n';

const encoder = new TextEncoder();

export interface GeneratedKeyPair {
  readonly keyId: string;
  /** Raw 32-byte public key, base64. Goes into client configuration. */
  readonly publicKey: string;
  /** PKCS#8 private key, base64. Server-side secret. Never commit, never ship to clients. */
  readonly privateKey: string;
}

function toBase64(bytes: ArrayBuffer): string {
  return Buffer.from(bytes).toString('base64');
}

function fromBase64(text: string, expectedLength?: number): Uint8Array<ArrayBuffer> | undefined {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return undefined;
  const bytes = Buffer.from(text, 'base64');
  if (bytes.toString('base64') !== text) return undefined;
  if (expectedLength !== undefined && bytes.length !== expectedLength) return undefined;
  return new Uint8Array(bytes);
}

export async function generateKeyPair(keyId: string): Promise<GeneratedKeyPair> {
  const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  if (!('publicKey' in pair)) throw new Error('Ed25519 key generation did not return a key pair');
  return {
    keyId,
    publicKey: toBase64(await crypto.subtle.exportKey('raw', pair.publicKey)),
    privateKey: toBase64(await crypto.subtle.exportKey('pkcs8', pair.privateKey)),
  };
}

/** Public half (raw 32 bytes, base64) of a PKCS#8 private key, e.g. to show which key the server signs with. */
export async function derivePublicKey(privateKey: string): Promise<string> {
  const raw = fromBase64(privateKey);
  if (!raw) throw new TypeError('signing key is not valid base64');
  const key = await crypto.subtle.importKey('pkcs8', raw, 'Ed25519', true, ['sign']);
  const jwk = await crypto.subtle.exportKey('jwk', key);
  if (typeof jwk.x !== 'string') throw new TypeError('signing key has no public component');
  return Buffer.from(jwk.x, 'base64url').toString('base64');
}

function messageFor(payload: BundlePayload): Uint8Array<ArrayBuffer> {
  return encoder.encode(DOMAIN + canonicalize(payload));
}

export async function payloadSha256(payload: BundlePayload): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(canonicalize(payload)));
  return Buffer.from(digest).toString('hex');
}

export interface SigningKey {
  readonly keyId: string;
  readonly privateKey: string;
}

export interface SignedResult {
  readonly bundle: SignedBundle;
  /** Hex SHA-256 of the canonical payload, stored next to the bundle as an integrity aid. */
  readonly payloadSha256: string;
}

export async function signBundle(payload: BundlePayload, key: SigningKey): Promise<SignedResult> {
  const parsed = BundlePayloadSchema.parse(payload);
  const raw = fromBase64(key.privateKey);
  if (!raw) throw new TypeError('signing key is not valid base64');
  const privateKey = await crypto.subtle.importKey('pkcs8', raw, 'Ed25519', false, ['sign']);
  const signature = toBase64(await crypto.subtle.sign('Ed25519', privateKey, messageFor(parsed)));
  return { bundle: { payload: parsed, signature, keyId: key.keyId }, payloadSha256: await payloadSha256(parsed) };
}

export type VerifyResult =
  | { readonly ok: true; readonly payload: BundlePayload; readonly keyId: string }
  | { readonly ok: false; readonly reason: 'malformed' | 'unknown_key' | 'bad_signature' };

/**
 * Checks that an untrusted bundle was signed by one of the trusted keys. Never throws: every failure is a
 * reason code, and the caller must treat any non-ok result as "do not use this configuration".
 */
export async function verifyBundle(input: unknown, trusted: readonly TrustedKey[]): Promise<VerifyResult> {
  const parsed = SignedBundleSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: 'malformed' };
  const bundle = parsed.data;
  if (bundle.payload.config.id !== bundle.payload.workspaceId) return { ok: false, reason: 'malformed' };

  const key = trusted.find((candidate) => candidate.keyId === bundle.keyId);
  if (!key) return { ok: false, reason: 'unknown_key' };

  const rawKey = fromBase64(key.publicKey, 32);
  const signature = fromBase64(bundle.signature, 64);
  if (!rawKey || !signature) return { ok: false, reason: 'bad_signature' };

  try {
    const publicKey = await crypto.subtle.importKey('raw', rawKey, 'Ed25519', false, ['verify']);
    const valid = await crypto.subtle.verify('Ed25519', publicKey, signature, messageFor(bundle.payload));
    return valid ? { ok: true, payload: bundle.payload, keyId: key.keyId } : { ok: false, reason: 'bad_signature' };
  } catch {
    return { ok: false, reason: 'bad_signature' };
  }
}

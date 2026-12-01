import { z } from 'zod';

/** What the signature covers. `config` is validated by the policy schema, not here. */
export const BundlePayloadSchema = z.strictObject({
  workspaceId: z.uuid(),
  version: z.number().int().min(1),
  issuedAt: z.iso.datetime(),
  config: z.looseObject({ id: z.string() }),
});
export type BundlePayload = z.infer<typeof BundlePayloadSchema>;

const BASE64_SIGNATURE = /^[A-Za-z0-9+/]{86}==$/;

/** A signed payload as stored by the backend and handed to clients. */
export const SignedBundleSchema = z.strictObject({
  payload: BundlePayloadSchema,
  signature: z.string().regex(BASE64_SIGNATURE),
  keyId: z.string().min(1).max(64),
});
export type SignedBundle = z.infer<typeof SignedBundleSchema>;

export interface TrustedKey {
  readonly keyId: string;
  /** Raw 32-byte Ed25519 public key, base64. */
  readonly publicKey: string;
}

export const TrustedKeysSchema = z
  .array(z.strictObject({ keyId: z.string().min(1).max(64), publicKey: z.string().regex(/^[A-Za-z0-9+/]{43}=$/) }))
  .max(16);

import { TrustedKeysSchema } from '@focuslock/policy-bundle';
import { z } from 'zod';

export interface PublicClientConfig {
  readonly backend: {
    readonly url: string;
    readonly anonKey: string;
  };
  readonly trustedKeys: readonly {
    readonly keyId: string;
    readonly publicKey: string;
  }[];
}

const PublicClientConfigSchema = z.strictObject({
  backend: z.strictObject({
    url: z.url(),
    anonKey: z.string().min(20),
  }),
  trustedKeys: TrustedKeysSchema,
});

const AnonJwtPayloadSchema = z.object({
  role: z.literal('anon'),
});

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

function isPublicSupabaseKey(key: string): boolean {
  if (key.startsWith('sb_publishable_')) return true;
  const payloadSegment = key.split('.')[1];
  if (!payloadSegment) return false;
  try {
    const payload: unknown = JSON.parse(Buffer.from(payloadSegment, 'base64url').toString('utf8'));
    return AnonJwtPayloadSchema.safeParse(payload).success;
  } catch {
    return false;
  }
}

/**
 * Builds the public desktop `client-config.json` payload matching the desktop client's trust rules.
 * Rejects non-HTTPS remote URLs, embedded credentials, and non-public (e.g. service_role) keys.
 */
export function buildPublicClientConfig(input: {
  readonly url: string;
  readonly anonKey: string;
  readonly keyId: string;
  readonly publicKey: string;
}): PublicClientConfig | null {
  const parsed = PublicClientConfigSchema.safeParse({
    backend: { url: input.url.trim(), anonKey: input.anonKey.trim() },
    trustedKeys: [{ keyId: input.keyId.trim(), publicKey: input.publicKey.trim() }],
  });
  if (!parsed.success) return null;

  let url: URL;
  try {
    url = new URL(parsed.data.backend.url);
  } catch {
    return null;
  }
  const isLoopback = LOOPBACK_HOSTS.has(url.hostname);
  if (url.protocol !== 'https:' && !(isLoopback && url.protocol === 'http:')) return null;
  if (url.username || url.password) return null;
  if (!isPublicSupabaseKey(parsed.data.backend.anonKey)) return null;

  const uniqueKeys = new Set(parsed.data.trustedKeys.map((entry) => entry.keyId));
  if (uniqueKeys.size !== parsed.data.trustedKeys.length) return null;

  return parsed.data;
}

export function formatPublicClientConfig(config: PublicClientConfig): string {
  return `${JSON.stringify(config, null, 2)}\n`;
}

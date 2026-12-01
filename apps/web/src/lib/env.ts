import { z } from 'zod';

const BackendEnvSchema = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_ANON_KEY: z.string().min(20),
});

const SigningEnvSchema = z.object({
  FOCUSLOCK_SIGNING_KEY_ID: z.string().min(1).max(64),
  FOCUSLOCK_SIGNING_PRIVATE_KEY: z.string().min(40),
});

export function backendEnv(): z.infer<typeof BackendEnvSchema> {
  const parsed = BackendEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY are not configured. For local development run `pnpm db:start && pnpm setup:local`.');
  }
  return parsed.data;
}

/** The private signing key is only ever read on the server, and only when a version is published. */
export function signingEnv(): { keyId: string; privateKey: string } | null {
  const parsed = SigningEnvSchema.safeParse(process.env);
  if (!parsed.success) return null;
  return { keyId: parsed.data.FOCUSLOCK_SIGNING_KEY_ID, privateKey: parsed.data.FOCUSLOCK_SIGNING_PRIVATE_KEY };
}

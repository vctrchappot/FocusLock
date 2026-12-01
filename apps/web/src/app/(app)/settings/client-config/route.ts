import { NextResponse } from 'next/server';
import { derivePublicKey } from '@focuslock/policy-bundle';
import { buildPublicClientConfig, formatPublicClientConfig } from '@/lib/client-config';
import { backendEnv, signingEnv } from '@/lib/env';
import { getRouteContext } from '@/lib/session';

export async function GET(): Promise<NextResponse> {
  const context = await getRouteContext();
  if (!context) return new NextResponse('Unauthorized', { status: 401 });

  const signing = signingEnv();
  if (!signing) return new NextResponse('Signing key is not configured.', { status: 503 });

  const publicKey = await derivePublicKey(signing.privateKey).catch(() => null);
  if (!publicKey) return new NextResponse('Signing key could not be loaded.', { status: 503 });

  const env = backendEnv();
  const config = buildPublicClientConfig({
    url: env.SUPABASE_URL,
    anonKey: env.SUPABASE_ANON_KEY,
    keyId: signing.keyId,
    publicKey,
  });
  if (!config) return new NextResponse('Backend client configuration is invalid.', { status: 503 });

  return new NextResponse(formatPublicClientConfig(config), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': 'attachment; filename="client-config.json"',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

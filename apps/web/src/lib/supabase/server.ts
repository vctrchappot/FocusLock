import { createServerClient } from '@supabase/ssr';
import type { Database } from '@focuslock/database';
import { cookies } from 'next/headers';
import { backendEnv } from '../env';

/**
 * Supabase client acting as the signed-in user. Every query runs under that user's row-level-security
 * policies; the web app has no service-role key and therefore cannot bypass them.
 */
export async function createClient() {
  const cookieStore = await cookies();
  const env = backendEnv();
  return createServerClient<Database>(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Called from a Server Component, which cannot write cookies. The proxy refreshes sessions instead.
        }
      },
    },
  });
}

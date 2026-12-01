import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

/** Landing point of the e-mail confirmation link. Always redirects within this application. */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code');
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL('/', request.nextUrl.origin));
  }
  return NextResponse.redirect(new URL('/login', request.nextUrl.origin));
}

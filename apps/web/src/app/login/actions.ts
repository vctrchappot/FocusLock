'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { messageFor } from '@/lib/errors';
import { createClient } from '@/lib/supabase/server';

export interface AuthFormState {
  readonly error?: string;
}

const CredentialsSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Bitte gib eine gültige E-Mail-Adresse ein.')),
  password: z.string().min(10, 'Das Passwort braucht mindestens 10 Zeichen.').max(200),
});

function parse(formData: FormData) {
  return CredentialsSchema.safeParse({ email: formData.get('email'), password: formData.get('password') });
}

export async function signIn(_previous: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = parse(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Ungültige Eingabe.' };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: messageFor(error.code) };
  redirect('/');
}

export async function signUp(_previous: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = parse(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Ungültige Eingabe.' };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp(parsed.data);
  if (error) return { error: messageFor(error.code) };
  // With e-mail confirmation enabled there is no session yet; the person has to follow the mailed link first.
  if (!data.session) return { error: 'Wir haben dir eine E-Mail geschickt. Bestätige die Adresse und melde dich dann an.' };
  redirect('/');
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}

'use client';

import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Alert } from '@/components/ui/feedback';
import { signIn, signUp, type AuthFormState } from './actions';

export function LoginForm({ mode }: { mode: 'login' | 'signup' }) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(mode === 'login' ? signIn : signUp, {});
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <Field label="E-Mail">{(props) => <Input {...props} name="email" type="email" autoComplete="email" required autoFocus />}</Field>
      <Field label="Passwort" hint={mode === 'signup' ? 'Mindestens 10 Zeichen.' : undefined}>
        {(props) => <Input {...props} name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={10} />}
      </Field>
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? 'Einen Moment …' : mode === 'login' ? 'Anmelden' : 'Konto erstellen'}
      </Button>
    </form>
  );
}

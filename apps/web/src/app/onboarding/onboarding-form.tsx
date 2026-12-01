'use client';

import { useActionState } from 'react';
import { Alert } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { createOrganization, type ActionState } from '../actions-org';

export function OnboardingForm() {
  const [state, action, pending] = useActionState<ActionState, FormData>(createOrganization, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="Name der Organisation" hint="Zum Beispiel „Gymnasium Musterstadt“.">
        {(props) => <Input {...props} name="name" required minLength={2} maxLength={120} autoFocus autoComplete="organization" />}
      </Field>
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? 'Wird angelegt …' : 'Organisation anlegen'}
      </Button>
    </form>
  );
}

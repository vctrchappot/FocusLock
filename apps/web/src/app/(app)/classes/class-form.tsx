'use client';

import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Alert } from '@/components/ui/feedback';
import { saveClass } from './actions';

export function ClassForm({ classroom }: { classroom?: { id: string; name: string } }) {
  const [error, action, pending] = useActionState(saveClass, null);
  return (
    <form action={action} className="flex max-w-md flex-col gap-3">
      {classroom ? <input type="hidden" name="id" value={classroom.id} /> : null}
      <Field label="Klassenname">
        {(props) => <Input {...props} name="name" defaultValue={classroom?.name} required maxLength={120} />}
      </Field>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div>
        <Button type="submit" variant="primary" disabled={pending}>
          {classroom ? 'Name speichern' : 'Klasse erstellen'}
        </Button>
      </div>
    </form>
  );
}

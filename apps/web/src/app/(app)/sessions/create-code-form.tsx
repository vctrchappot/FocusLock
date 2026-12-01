'use client';

import { useActionState } from 'react';
import { CopyButton } from '@/components/builder/copy-button';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Alert } from '@/components/ui/feedback';
import { createSessionCode, type CreateCodeState } from './actions';

export interface VersionOption {
  readonly id: string;
  readonly label: string;
}

export function CreateCodeForm({ versions, preselected, classId }: { versions: readonly VersionOption[]; preselected?: string | undefined; classId?: string }) {
  const [state, action, pending] = useActionState<CreateCodeState, FormData>(createSessionCode, {});
  if (versions.length === 0) {
    return <p className="text-sm text-muted-foreground">{classId ? 'Veröffentliche zuerst einen Arbeitsbereich mit Dokumenteditor.' : 'Veröffentliche zuerst einen Arbeitsbereich.'}</p>;
  }
  return (
    <form action={action} className="flex flex-col gap-4">
      {classId ? <input type="hidden" name="classId" value={classId} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Version">
          {(props) => (
            <Select {...props} name="versionId" defaultValue={versions.some((v) => v.id === preselected) ? preselected : versions[0]?.id}>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Gültig für">
          {(props) => (
            <Select {...props} name="ttl" defaultValue="1d">
              <option value="1h">1 Stunde</option>
              <option value="4h">4 Stunden</option>
              <option value="1d">1 Tag</option>
              <option value="7d">7 Tage</option>
            </Select>
          )}
        </Field>
        <Field label="Höchstens so viele Geräte" hint="Jedes Gerät zählt einmal, auch bei mehrfacher Anmeldung.">
          {(props) => <Input {...props} name="maxClients" type="number" min={1} max={500} defaultValue={30} inputMode="numeric" />}
        </Field>
        <Field label={classId ? "Aufgabentitel" : "Bezeichnung (optional)"}>
          {(props) => <Input {...props} name="label" maxLength={80} required={Boolean(classId)} />}
        </Field>
      </div>
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.code ? (
        <Alert tone="success">
          <p className="text-xs text-muted-foreground">Neuer Code. Gib ihn den Lernenden weiter:</p>
          <div className="mt-1 flex items-center gap-3">
            <output className="font-mono text-2xl font-semibold tracking-widest" data-testid="new-code">
              {state.code}
            </output>
            <CopyButton text={state.code} />
          </div>
        </Alert>
      ) : null}
      <div>
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? 'Wird erzeugt …' : (classId ? 'Aufgabe erstellen' : 'Code erzeugen')}
        </Button>
      </div>
    </form>
  );
}

'use client';

import { useActionState } from 'react';
import { ORG_ROLES, type OrgRole } from '@focuslock/database';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Alert } from '@/components/ui/feedback';
import { addMember, changeMemberRole, removeMember, renameOrganization, type ActionState } from '../../actions-org';

export const ROLE_LABEL: Record<OrgRole, string> = { owner: 'Inhaber/in', admin: 'Admin', teacher: 'Lehrkraft' };

function Status({ state }: { state: ActionState }) {
  if (state.error) return <Alert tone="danger">{state.error}</Alert>;
  if (state.ok) return <Alert tone="success">{state.ok}</Alert>;
  return null;
}

export function RenameForm({ name }: { name: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(renameOrganization, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <Field label="Name der Organisation">{(props) => <Input {...props} name="name" defaultValue={name} required minLength={2} maxLength={120} />}</Field>
      <Status state={state} />
      <div>
        <Button type="submit" variant="primary" size="sm" disabled={pending}>
          Speichern
        </Button>
      </div>
    </form>
  );
}

export function AddMemberForm({ canGrantOwner }: { canGrantOwner: boolean }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(addMember, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
        <Field label="E-Mail-Adresse" hint="Die Person muss bereits ein FocusLock-Konto haben.">
          {(props) => <Input {...props} name="email" type="email" required autoComplete="off" />}
        </Field>
        <Field label="Rolle">
          {(props) => (
            <Select {...props} name="role" defaultValue="teacher">
              {ORG_ROLES.filter((role) => canGrantOwner || role !== 'owner').map((role) => (
                <option key={role} value={role}>
                  {ROLE_LABEL[role]}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <Status state={state} />
      <div>
        <Button type="submit" size="sm" disabled={pending}>
          Hinzufügen
        </Button>
      </div>
    </form>
  );
}

export function MemberRow({ userId, label, role, editable, canGrantOwner, isSelf }: { userId: string; label: string; role: OrgRole; editable: boolean; canGrantOwner: boolean; isSelf: boolean }) {
  const [roleState, roleAction, rolePending] = useActionState<ActionState, FormData>(changeMemberRole, {});
  const [removeState, removeAction, removePending] = useActionState<ActionState, FormData>(removeMember, {});
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">
            {label}
            {isSelf ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">(du)</span> : null}
          </p>
          {!editable ? <p className="text-xs text-muted-foreground">{ROLE_LABEL[role]}</p> : null}
        </div>
        {editable ? (
          <div className="flex items-center gap-2">
            <form action={roleAction} className="flex items-center gap-2">
              <input type="hidden" name="userId" value={userId} />
              <select name="role" defaultValue={role} aria-label={`Rolle von ${label}`} className="h-8 rounded-control border border-border-strong bg-surface px-2 text-sm">
                {ORG_ROLES.filter((r) => canGrantOwner || r !== 'owner' || r === role).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </select>
              <Button type="submit" size="sm" disabled={rolePending}>
                Ändern
              </Button>
            </form>
            <form action={removeAction}>
              <input type="hidden" name="userId" value={userId} />
              <Button type="submit" size="sm" variant="danger" disabled={removePending}>
                {isSelf ? 'Verlassen' : 'Entfernen'}
              </Button>
            </form>
          </div>
        ) : null}
      </div>
      {roleState.error || removeState.error ? <div className="mt-2"><Alert tone="danger">{roleState.error ?? removeState.error}</Alert></div> : null}
    </li>
  );
}

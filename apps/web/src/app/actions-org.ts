'use server';

import { ORG_ROLES } from '@focuslock/database';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { messageFor } from '@/lib/errors';
import { ORG_COOKIE, getContext, getUser } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';

export interface ActionState {
  readonly error?: string;
  readonly ok?: string;
}

const NameSchema = z.string().trim().min(2, 'Der Name braucht mindestens 2 Zeichen.').max(120, 'Der Name ist zu lang.');

export async function createOrganization(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const name = NameSchema.safeParse(formData.get('name'));
  if (!name.success) return { error: name.error.issues[0]?.message ?? 'Ungültiger Name.' };
  if (!(await getUser())) redirect('/login');
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('create_organization', { p_name: name.data });
  if (error) return { error: messageFor(error.message) };
  (await cookies()).set(ORG_COOKIE, data, { path: '/', sameSite: 'lax', httpOnly: true, maxAge: 60 * 60 * 24 * 365 });
  redirect('/');
}

export async function switchOrganization(formData: FormData): Promise<void> {
  const orgId = z.uuid().safeParse(formData.get('orgId'));
  if (!orgId.success) return;
  const context = await getContext();
  // Only organisations the user belongs to can be selected; RLS would hide everything else anyway.
  if (!context.memberships.some((m) => m.orgId === orgId.data)) return;
  (await cookies()).set(ORG_COOKIE, orgId.data, { path: '/', sameSite: 'lax', httpOnly: true, maxAge: 60 * 60 * 24 * 365 });
  redirect('/');
}

const RoleSchema = z.enum(ORG_ROLES);

export async function addMember(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({ email: z.string().trim().toLowerCase().pipe(z.email('Bitte gib eine gültige E-Mail-Adresse ein.')), role: RoleSchema })
    .safeParse({ email: formData.get('email'), role: formData.get('role') });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Ungültige Eingabe.' };
  const context = await getContext();
  const supabase = await createClient();
  const { error } = await supabase.rpc('add_member_by_email', { p_org: context.current.orgId, p_email: parsed.data.email, p_role: parsed.data.role });
  if (error) return { error: messageFor(error.message) };
  revalidatePath('/settings');
  return { ok: 'Mitglied hinzugefügt.' };
}

export async function changeMemberRole(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ userId: z.uuid(), role: RoleSchema }).safeParse({ userId: formData.get('userId'), role: formData.get('role') });
  if (!parsed.success) return { error: 'Ungültige Eingabe.' };
  const context = await getContext();
  const supabase = await createClient();
  const { data, error } = await supabase.from('memberships').update({ role: parsed.data.role }).eq('org_id', context.current.orgId).eq('user_id', parsed.data.userId).select('user_id');
  if (error) return { error: messageFor(error.message) };
  // Row-level security turns a forbidden change into "no rows" rather than an error.
  if (data.length === 0) return { error: messageFor('forbidden') };
  revalidatePath('/settings');
  return { ok: 'Rolle geändert.' };
}

export async function removeMember(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const userId = z.uuid().safeParse(formData.get('userId'));
  if (!userId.success) return { error: 'Ungültige Eingabe.' };
  const context = await getContext();
  const supabase = await createClient();
  const { data, error } = await supabase.from('memberships').delete().eq('org_id', context.current.orgId).eq('user_id', userId.data).select('user_id');
  if (error) return { error: messageFor(error.message) };
  if (data.length === 0) return { error: messageFor('forbidden') };
  revalidatePath('/settings');
  return { ok: 'Mitglied entfernt.' };
}

export async function renameOrganization(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const name = NameSchema.safeParse(formData.get('name'));
  if (!name.success) return { error: name.error.issues[0]?.message ?? 'Ungültiger Name.' };
  const context = await getContext();
  const supabase = await createClient();
  const { data, error } = await supabase.from('organizations').update({ name: name.data }).eq('id', context.current.orgId).select('id');
  if (error) return { error: messageFor(error.message) };
  if (data.length === 0) return { error: messageFor('forbidden') };
  revalidatePath('/', 'layout');
  return { ok: 'Name geändert.' };
}

'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getContext } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';

export async function saveClass(_previous: string | null, form: FormData): Promise<string | null> {
  const parsed = z.object({ name: z.string().trim().min(1).max(120), id: z.uuid().optional() }).safeParse({
    name: form.get('name'),
    id: form.get('id') ?? undefined,
  });
  if (!parsed.success) return 'Bitte gib einen gültigen Klassennamen ein.';
  const { current } = await getContext();
  const supabase = await createClient();
  const { id, name } = parsed.data;
  const { data, error } = await (id
    ? supabase.from('classes').update({ name }).eq('org_id', current.orgId).eq('id', id)
    : supabase.from('classes').insert({ name, org_id: current.orgId })
  ).select('id').single();
  if (error?.code === '23505') return 'Es gibt bereits eine Klasse mit diesem Namen.';
  if (error) return 'Die Klasse konnte nicht gespeichert werden.';
  revalidatePath('/classes');
  revalidatePath(`/classes/${data.id}`);
  return null;
}

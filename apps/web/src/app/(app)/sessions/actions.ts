'use server';

import { generateSessionCode, formatSessionCode } from '@focuslock/database';
import { randomInt } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { messageFor } from '@/lib/errors';
import { getContext } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';

export interface CreateCodeState {
  readonly error?: string;
  /** Display form of the new code (`XXXXX-XXXXX`). */
  readonly code?: string;
}

const TTL_MINUTES = { '1h': 60, '4h': 240, '1d': 1440, '7d': 10_080 } as const;

const CreateSchema = z.object({
  versionId: z.uuid('Bitte wähle eine veröffentlichte Version.'),
  ttl: z.enum(['1h', '4h', '1d', '7d']),
  maxClients: z.coerce.number().int().min(1, 'Mindestens 1 Gerät.').max(500, 'Höchstens 500 Geräte.'),
  classId: z.uuid().optional(),
  label: z.string().trim().max(80, 'Die Bezeichnung ist zu lang.').optional(),
});

export async function createSessionCode(_previous: CreateCodeState, formData: FormData): Promise<CreateCodeState> {
  const parsed = CreateSchema.safeParse({
    versionId: formData.get('versionId'),
    classId: formData.get('classId') ?? undefined,
    ttl: formData.get('ttl'),
    maxClients: formData.get('maxClients'),
    label: formData.get('label') || undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Ungültige Eingabe.' };

  if (parsed.data.classId && !parsed.data.label) return { error: 'Gib der Aufgabe einen Titel.' };

  const context = await getContext();
  const supabase = await createClient();
  const { data: version } = await supabase.from('workspace_versions').select('id, org_id').eq('org_id', context.current.orgId).eq('id', parsed.data.versionId).maybeSingle();
  if (!version) return { error: messageFor('forbidden') };

  const expiresAt = new Date(Date.now() + TTL_MINUTES[parsed.data.ttl] * 60_000).toISOString();
  // A collision of two random 50-bit codes is practically impossible, but the unique constraint is the arbiter.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = generateSessionCode(randomInt);
    const { error } = await supabase.from('session_codes').insert({
      org_id: version.org_id,
      workspace_version_id: version.id,
      code,
      class_id: parsed.data.classId,
      label: parsed.data.label ?? null,
      created_by: context.userId,
      expires_at: expiresAt,
      max_clients: parsed.data.maxClients,
    });
    if (!error) {
      revalidatePath('/sessions');
      if (parsed.data.classId) revalidatePath(`/classes/${parsed.data.classId}`);
      return { code: formatSessionCode(code) };
    }
    if (error.code !== '23505') return { error: messageFor(error.message) };
  }
  return { error: 'Es konnte kein freier Code erzeugt werden. Bitte versuche es erneut.' };
}

export async function revokeSessionCode(formData: FormData): Promise<void> {
  const id = z.uuid().safeParse(formData.get('id'));
  if (!id.success) return;
  await getContext();
  const supabase = await createClient();
  await supabase.rpc('revoke_session_code', { p_code_id: id.data });
  revalidatePath('/sessions');
  revalidatePath(`/assignments/${id.data}`);
}

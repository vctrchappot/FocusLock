'use server';

import { MAX_CONFIG_BYTES, PanelSchema, PolicySchema } from '@focuslock/policy-schema';
import { BundlePayloadSchema, signBundle } from '@focuslock/policy-bundle';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { probePanelDependencies, type PanelHostCheckResult } from '@/lib/builder/host-check';
import { BUILT_IN_TEMPLATES } from '@/lib/builder/templates';
import { configToModel, modelToConfig } from '@/lib/builder/model';
import { validateConfig } from '@/lib/builder/validate';
import { signingEnv } from '@/lib/env';
import { messageFor } from '@/lib/errors';
import { getContext } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import type { Json } from '@focuslock/database';

export type SaveResult = { readonly ok: true } | { readonly ok: false; readonly error: string };
export type PublishResult =
  | { readonly ok: true; readonly version: number }
  | { readonly ok: false; readonly error: string; readonly issues?: readonly string[] };
export type HostCheckActionResult =
  | { readonly ok: true; readonly results: readonly PanelHostCheckResult[] }
  | { readonly ok: false; readonly error: string };

const HostCheckInputSchema = z.object({
  panels: z.array(PanelSchema).min(1).max(2),
  policy: PolicySchema,
});

const IdSchema = z.uuid();
/** A draft may be incomplete, so it is only required to be a reasonably small JSON object. */
const DraftSchema = z.record(z.string(), z.unknown()).refine((draft) => JSON.stringify(draft).length <= MAX_CONFIG_BYTES, 'Der Entwurf ist zu groß.');

const asJson = (value: unknown): NonNullable<Json> => JSON.parse(JSON.stringify(value)) as NonNullable<Json>;

// ---------------------------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------------------------

const CreateSchema = z.object({ source: z.string().min(1).max(80), kind: z.enum(['workspace', 'template']).default('workspace') });

/** Creates a workspace (or template) from a built-in template or from one of the organisation's templates. */
export async function createWorkspace(formData: FormData): Promise<void> {
  const parsed = CreateSchema.safeParse({ source: formData.get('source'), kind: formData.get('kind') ?? undefined });
  if (!parsed.success) redirect('/workspaces/new');
  const context = await getContext();
  const supabase = await createClient();

  let draft: Record<string, unknown> | undefined;
  const [type, key] = parsed.data.source.split(':', 2);
  if (type === 'builtin') {
    const template = BUILT_IN_TEMPLATES.find((t) => t.key === key);
    if (template) draft = modelToConfig(template.build(), 'draft');
  } else if (type === 'template' && IdSchema.safeParse(key).success) {
    const { data } = await supabase.from('workspaces').select('draft').eq('id', key ?? '').eq('kind', 'template').maybeSingle();
    if (data) draft = modelToConfig(configToModel(data.draft), 'draft');
  }
  if (!draft) redirect('/workspaces/new');

  const { data, error } = await supabase
    .from('workspaces')
    .insert({ org_id: context.current.orgId, kind: parsed.data.kind, draft: asJson(draft), created_by: context.userId })
    .select('id')
    .single();
  if (error) throw new Error(messageFor(error.message));
  revalidatePath('/workspaces');
  redirect(`/workspaces/${data.id}`);
}

// ---------------------------------------------------------------------------------------------
// Save draft
// ---------------------------------------------------------------------------------------------

export async function saveDraft(workspaceId: string, draft: unknown): Promise<SaveResult> {
  const id = IdSchema.safeParse(workspaceId);
  const body = DraftSchema.safeParse(draft);
  if (!id.success || !body.success) return { ok: false, error: 'Der Entwurf konnte nicht gespeichert werden (ungültige Daten).' };
  await getContext();
  const supabase = await createClient();
  const { data, error } = await supabase.from('workspaces').update({ draft: asJson(body.data) }).eq('id', id.data).select('id');
  if (error) return { ok: false, error: messageFor(error.message) };
  if (data.length === 0) return { ok: false, error: messageFor('forbidden') };
  revalidatePath('/workspaces');
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// Publish
// ---------------------------------------------------------------------------------------------

/**
 * Turns the stored draft into a signed, immutable version. The draft is read from the database, never taken
 * from the caller, so what gets signed is exactly what was saved and validated here.
 */
export async function publishWorkspace(workspaceId: string): Promise<PublishResult> {
  const id = IdSchema.safeParse(workspaceId);
  if (!id.success) return { ok: false, error: 'Ungültige Anfrage.' };
  await getContext();

  const signing = signingEnv();
  if (!signing) return { ok: false, error: 'Der Signaturschlüssel des Servers ist nicht eingerichtet. Siehe Einstellungen.' };

  const supabase = await createClient();
  const { data: workspace } = await supabase.from('workspaces').select('id, kind, draft').eq('id', id.data).maybeSingle();
  if (!workspace) return { ok: false, error: messageFor('forbidden') };
  if (workspace.kind !== 'workspace') return { ok: false, error: 'Vorlagen können nicht veröffentlicht werden.' };

  const draft = DraftSchema.safeParse(workspace.draft);
  if (!draft.success) return { ok: false, error: 'Der gespeicherte Entwurf ist beschädigt.' };
  const config: Record<string, unknown> = { ...draft.data, id: workspace.id };

  const validation = validateConfig(config);
  if (!validation.ok) {
    return { ok: false, error: 'Der Arbeitsbereich ist noch nicht gültig.', issues: validation.issues.map((i) => `${i.path}: ${i.message}`) };
  }

  // Keep timed hint texts out of the signed client bundle; PostgreSQL releases each hint only when due.
  const { hints: rawHints, ...bundleConfig } = config;
  const hints = Array.isArray(rawHints) ? rawHints : [];

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { data: latest } = await supabase.from('workspace_versions').select('version').eq('workspace_id', workspace.id).order('version', { ascending: false }).limit(1).maybeSingle();
    const version = (latest?.version ?? 0) + 1;
    const payload = BundlePayloadSchema.parse({ workspaceId: workspace.id, version, issuedAt: new Date().toISOString(), config: bundleConfig });
    const signed = await signBundle(payload, signing);
    const { error } = await supabase.rpc('publish_workspace', {
      p_workspace_id: workspace.id,
      p_payload: asJson(signed.bundle.payload),
      p_payload_sha256: signed.payloadSha256,
      p_key_id: signed.bundle.keyId,
      p_signature: signed.bundle.signature,
      p_hints: asJson(hints),
    });
    if (!error) {
      revalidatePath('/workspaces');
      revalidatePath(`/workspaces/${workspace.id}`);
      return { ok: true, version };
    }
    // Someone else published between reading the latest version and writing ours: look again.
    if (!error.message.includes('version_conflict')) return { ok: false, error: messageFor(error.message) };
  }
  return { ok: false, error: messageFor('version_conflict') };
}

// ---------------------------------------------------------------------------------------------
// Template / delete
// ---------------------------------------------------------------------------------------------

export async function saveAsTemplate(workspaceId: string): Promise<SaveResult> {
  const id = IdSchema.safeParse(workspaceId);
  if (!id.success) return { ok: false, error: 'Ungültige Anfrage.' };
  const context = await getContext();
  const supabase = await createClient();
  const { data: source } = await supabase.from('workspaces').select('draft').eq('id', id.data).maybeSingle();
  if (!source) return { ok: false, error: messageFor('forbidden') };
  const { error } = await supabase.from('workspaces').insert({ org_id: context.current.orgId, kind: 'template', draft: source.draft, created_by: context.userId });
  if (error) return { ok: false, error: messageFor(error.message) };
  revalidatePath('/templates');
  return { ok: true };
}

export async function deleteWorkspace(formData: FormData): Promise<void> {
  const id = IdSchema.safeParse(formData.get('id'));
  if (!id.success) return;
  const kind = formData.get('kind') === 'template' ? 'template' : 'workspace';
  await getContext();
  const supabase = await createClient();
  await supabase.from('workspaces').delete().eq('id', id.data);
  revalidatePath('/workspaces');
  revalidatePath('/templates');
  redirect(kind === 'template' ? '/templates' : '/workspaces');
}

// ---------------------------------------------------------------------------------------------
// Host-dependency checker
// ---------------------------------------------------------------------------------------------

/**
 * Probes all configured website panel start URLs from the server and evaluates redirects and
 * static HTML subresources against the current draft policy.
 */
export async function checkHostDependencies(draft: unknown): Promise<HostCheckActionResult> {
  await getContext();
  const body = DraftSchema.safeParse(draft);
  if (!body.success) return { ok: false, error: 'Der Entwurf konnte nicht geprüft werden (ungültige Daten).' };

  const parsed = HostCheckInputSchema.safeParse(body.data);
  if (!parsed.success) {
    return {
      ok: false,
      error: 'Bitte prüfe zuerst die Start-Adresse(n) und Netzwerkregeln auf Syntaxfehler, bevor du Abhängigkeiten prüfst.',
    };
  }

  const websitePanels = parsed.data.panels.filter((panel) => panel.type === 'website');
  if (websitePanels.length === 0) {
    return { ok: false, error: 'Es ist keine Webseite als Bereich konfiguriert.' };
  }

  const results = await Promise.all(websitePanels.map((panel) => probePanelDependencies(panel, parsed.data.policy)));
  return { ok: true, results };
}

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft, Trash2 } from 'lucide-react';
import { z } from 'zod';
import { WorkspaceBuilder } from '@/components/builder/workspace-builder';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/card';
import { signingEnv } from '@/lib/env';
import { getContext } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { deleteWorkspace } from '../actions';

export const metadata: Metadata = { title: 'Arbeitsbereich' };

export default async function WorkspacePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  await getContext();
  const supabase = await createClient();

  const { data: workspace } = await supabase.from('workspaces').select('id, kind, name, draft').eq('id', id).maybeSingle();
  if (!workspace) notFound();
  const { data: versions } = await supabase.from('workspace_versions').select('id, version, published_at, payload, hints').eq('workspace_id', id).order('version', { ascending: false });

  const latestVersion = versions?.[0];
  const latestPayload = latestVersion?.payload;
  const rawPublishedConfig = latestPayload && typeof latestPayload === 'object' && !Array.isArray(latestPayload) ? (latestPayload.config ?? null) : null;
  const latestHints = Array.isArray(latestVersion?.hints) && latestVersion.hints.length > 0 ? latestVersion.hints : null;
  const publishedConfig =
    rawPublishedConfig && typeof rawPublishedConfig === 'object' && !Array.isArray(rawPublishedConfig) && latestHints && !('hints' in rawPublishedConfig)
      ? { ...rawPublishedConfig, hints: latestHints }
      : rawPublishedConfig;
  const isTemplate = workspace.kind === 'template';

  return (
    <>
      <Link href={isTemplate ? '/templates' : '/workspaces'} className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" aria-hidden /> {isTemplate ? 'Vorlagen' : 'Arbeitsbereiche'}
      </Link>
      <PageHeader
        title={workspace.name ?? 'Ohne Titel'}
        description={isTemplate ? 'Vorlage. Daraus lassen sich neue Arbeitsbereiche erstellen; Vorlagen selbst werden nicht veröffentlicht.' : 'Entwurf bearbeiten, prüfen und als signierte Version veröffentlichen.'}
        actions={
          <form action={deleteWorkspace}>
            <input type="hidden" name="id" value={workspace.id} />
            <input type="hidden" name="kind" value={workspace.kind} />
            <ConfirmDelete isTemplate={isTemplate} versionCount={versions?.length ?? 0} />
          </form>
        }
      />
      <WorkspaceBuilder
        workspaceId={workspace.id}
        kind={isTemplate ? 'template' : 'workspace'}
        initialDraft={workspace.draft}
        publishedConfig={publishedConfig}
        versions={(versions ?? []).map((v) => ({ id: v.id, version: v.version, publishedAt: v.published_at }))}
        signingConfigured={signingEnv() !== null}
      />
    </>
  );
}

function ConfirmDelete({ isTemplate, versionCount }: { isTemplate: boolean; versionCount: number }) {
  return (
    <details className="relative">
      <summary className="inline-flex h-9 cursor-pointer list-none items-center gap-1.5 rounded-control border border-border-strong bg-surface px-3.5 text-sm font-medium text-danger hover:bg-danger-soft">
        <Trash2 className="size-4" aria-hidden /> Löschen
      </summary>
      <div className="absolute right-0 z-10 mt-1 w-72 rounded-panel border border-border-strong bg-surface p-3 shadow-lg">
        <p className="text-sm">
          {isTemplate
            ? 'Diese Vorlage wird endgültig gelöscht.'
            : `Der Arbeitsbereich wird endgültig gelöscht${versionCount > 0 ? `, einschließlich ${versionCount} veröffentlichter ${versionCount === 1 ? 'Version' : 'Versionen'} und aller Sitzungscodes. Neue Anmeldungen mit diesen Codes sind danach nicht mehr möglich` : ''}.`}
        </p>
        <Button type="submit" variant="danger" size="sm" className="mt-3">
          Endgültig löschen
        </Button>
      </div>
    </details>
  );
}

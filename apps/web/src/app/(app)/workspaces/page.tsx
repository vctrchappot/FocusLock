import type { Metadata } from 'next';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { buttonClass } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/card';
import { Badge, EmptyState } from '@/components/ui/feedback';
import { getContext } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { dateTime } from '@/lib/time';

export const metadata: Metadata = { title: 'Arbeitsbereiche' };

export default async function WorkspacesPage() {
  const context = await getContext();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('workspaces')
    .select('id, name, updated_at, workspace_versions(version)')
    .eq('org_id', context.current.orgId)
    .eq('kind', 'workspace')
    .order('updated_at', { ascending: false });
  if (error) throw new Error(error.message);

  return (
    <>
      <PageHeader
        title="Arbeitsbereiche"
        description="Ein Arbeitsbereich legt fest, was Lernende sehen und tun dürfen. Veröffentlichte Versionen sind unveränderlich."
        actions={
          <Link href="/workspaces/new" className={buttonClass('primary')}>
            <Plus className="size-4" aria-hidden /> Neuer Arbeitsbereich
          </Link>
        }
      />
      {data.length === 0 ? (
        <EmptyState title="Noch keine Arbeitsbereiche">Starte mit einer Vorlage, zum Beispiel „Recherche mit Wikipedia“.</EmptyState>
      ) : (
        <Card>
          <ul className="divide-y divide-border">
            {data.map((workspace) => {
              const latest = Math.max(0, ...workspace.workspace_versions.map((v) => v.version));
              return (
                <li key={workspace.id}>
                  <Link href={`/workspaces/${workspace.id}`} className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-muted">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{workspace.name ?? 'Ohne Titel'}</p>
                      <p className="text-xs text-muted-foreground">Zuletzt geändert {dateTime.format(new Date(workspace.updated_at))}</p>
                    </div>
                    {latest > 0 ? <Badge tone="success">Version {latest}</Badge> : <Badge>Entwurf</Badge>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}

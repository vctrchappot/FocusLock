import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClass } from '@/components/ui/button';
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { BUILT_IN_TEMPLATES } from '@/lib/builder/templates';
import { getContext } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { createWorkspace } from '../workspaces/actions';

export const metadata: Metadata = { title: 'Vorlagen' };

export default async function TemplatesPage() {
  const context = await getContext();
  const supabase = await createClient();
  const { data: own } = await supabase.from('workspaces').select('id, name').eq('org_id', context.current.orgId).eq('kind', 'template').order('name');
  return (
    <>
      <PageHeader title="Vorlagen" description="Ausgangspunkte für neue Arbeitsbereiche. Eigene Vorlagen entstehen im Builder über „Als Vorlage speichern“." />
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader title="Eigene Vorlagen" description="Für alle Lehrkräfte der Organisation sichtbar." />
          <CardBody>
            {(own ?? []).length === 0 ? (
              <EmptyState title="Noch keine eigenen Vorlagen" />
            ) : (
              <ul className="divide-y divide-border">
                {(own ?? []).map((template) => (
                  <li key={template.id} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="truncate text-sm font-medium">{template.name ?? 'Ohne Titel'}</span>
                    <div className="flex items-center gap-2">
                      <Link href={`/workspaces/${template.id}`} className={buttonClass('ghost', 'sm')}>
                        Bearbeiten
                      </Link>
                      <form action={createWorkspace}>
                        <input type="hidden" name="source" value={`template:${template.id}`} />
                        <Button type="submit" size="sm">
                          Arbeitsbereich erstellen
                        </Button>
                      </form>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Mitgelieferte Vorlagen" />
          <CardBody>
            <ul className="divide-y divide-border">
              {BUILT_IN_TEMPLATES.map((template) => (
                <li key={template.key} className="flex items-center justify-between gap-4 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{template.name}</p>
                    <p className="text-xs text-muted-foreground">{template.description}</p>
                  </div>
                  <form action={createWorkspace}>
                    <input type="hidden" name="source" value={`builtin:${template.key}`} />
                    <Button type="submit" size="sm">
                      Arbeitsbereich erstellen
                    </Button>
                  </form>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      </div>
    </>
  );
}

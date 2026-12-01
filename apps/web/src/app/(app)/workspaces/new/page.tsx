import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardBody, PageHeader } from '@/components/ui/card';
import { BUILT_IN_TEMPLATES } from '@/lib/builder/templates';
import { getContext } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { createWorkspace } from '../actions';

export const metadata: Metadata = { title: 'Neuer Arbeitsbereich' };

export default async function NewWorkspacePage() {
  const context = await getContext();
  const supabase = await createClient();
  const { data: own } = await supabase.from('workspaces').select('id, name').eq('org_id', context.current.orgId).eq('kind', 'template').order('name');
  const options = [
    ...BUILT_IN_TEMPLATES.map((t) => ({ source: `builtin:${t.key}`, name: t.name, description: t.description })),
    ...(own ?? []).map((t) => ({ source: `template:${t.id}`, name: t.name ?? 'Ohne Titel', description: 'Eigene Vorlage der Organisation.' })),
  ];
  return (
    <>
      <Link href="/workspaces" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" aria-hidden /> Arbeitsbereiche
      </Link>
      <PageHeader title="Neuer Arbeitsbereich" description="Wähle einen Ausgangspunkt. Alles lässt sich danach anpassen." />
      <ul className="grid gap-4 sm:grid-cols-2">
        {options.map((option) => (
          <li key={option.source}>
            <Card className="h-full">
              <CardBody className="flex h-full flex-col gap-3">
                <div>
                  <h2 className="text-sm font-semibold">{option.name}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{option.description}</p>
                </div>
                <form action={createWorkspace} className="mt-auto">
                  <input type="hidden" name="source" value={option.source} />
                  <Button type="submit" variant="primary" size="sm">
                    Verwenden
                  </Button>
                </form>
              </CardBody>
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}

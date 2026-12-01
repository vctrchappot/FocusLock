import Link from 'next/link';
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { getContext } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { ClassForm } from './class-form';

export default async function ClassesPage() {
  const { current } = await getContext();
  const supabase = await createClient();
  const { data: classes, error } = await supabase.from('classes').select('id, name').eq('org_id', current.orgId).order('name');
  if (error) throw new Error('Could not load classes.');

  return (
    <>
      <PageHeader title="Klassen" />
      <div className="grid gap-6">
        <Card>
          <CardHeader title="Neue Klasse" />
          <CardBody><ClassForm /></CardBody>
        </Card>
        <Card>
          <CardHeader title="Klassen dieser Organisation" />
          <CardBody>
            {classes.length === 0 ? <EmptyState title="Noch keine Klassen" /> : (
              <ul className="divide-y divide-border">
                {classes.map((item) => (
                  <li key={item.id}><Link className="block py-3 text-primary hover:underline" href={`/classes/${item.id}`}>{item.name}</Link></li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}

import { formatSessionCode } from '@focuslock/database';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { getContext } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { CreateCodeForm } from '../../sessions/create-code-form';
import { ClassForm } from '../class-form';

export default async function ClassPage({ params }: { params: Promise<{ classId: string }> }) {
  const classId = z.uuid().safeParse((await params).classId);
  if (!classId.success) notFound();
  const { current } = await getContext();
  const supabase = await createClient();
  const [{ data: classroom, error: classError }, { data: versions, error: versionError }, { data: assignments, error: assignmentError }] = await Promise.all([
    supabase.from('classes').select('id, name').eq('org_id', current.orgId).eq('id', classId.data).maybeSingle(),
    supabase.from('workspace_versions').select('id, version, workspaces(name)').eq('org_id', current.orgId)
      .filter('payload->config->panels', 'cs', '[{"type":"document"}]').order('published_at', { ascending: false }),
    supabase.from('session_codes').select('id, label, code').eq('org_id', current.orgId).eq('class_id', classId.data)
      .order('created_at', { ascending: false }),
  ]);
  if (classError || versionError || assignmentError) throw new Error('Could not load class details.');
  if (!classroom) notFound();

  return (
    <>
      <PageHeader title={classroom.name} />
      <div className="grid gap-6">
        <Card>
          <CardHeader title="Neue Aufgabe" />
          <CardBody>
            <CreateCodeForm classId={classroom.id} versions={versions.map((v) => ({ id: v.id, label: `${v.workspaces.name} · Version ${v.version}` }))} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Aufgaben und Abgaben" />
          <CardBody>
            {assignments.length === 0 ? <EmptyState title="Noch keine Aufgaben" /> : (
              <ul className="divide-y divide-border">
                {assignments.map((assignment) => (
                  <li key={assignment.id}>
                    <Link className="flex items-center justify-between gap-3 py-3 text-primary hover:underline" href={`/assignments/${assignment.id}`}>
                      <span>{assignment.label}</span><span className="font-mono text-xs">{formatSessionCode(assignment.code)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Klasse umbenennen" />
          <CardBody><ClassForm key={classroom.name} classroom={classroom} /></CardBody>
        </Card>
      </div>
    </>
  );
}

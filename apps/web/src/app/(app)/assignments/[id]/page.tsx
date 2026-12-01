import { formatSessionCode } from '@focuslock/database';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { revokeSessionCode } from '../../sessions/actions';
import { Button, buttonClass } from '@/components/ui/button';
import { CopyButton } from '@/components/builder/copy-button';
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { getContext } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { currentTime, dateTime } from '@/lib/time';

export default async function AssignmentPage({ params }: { params: Promise<{ id: string }> }) {
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const { current } = await getContext();
  const supabase = await createClient();
  const { data: assignment, error } = await supabase.from('session_codes').select('id, class_id, label, code, expires_at, revoked_at')
    .eq('org_id', current.orgId).eq('id', id.data).maybeSingle();
  if (error) throw new Error('Could not load assignment.');
  if (!assignment?.class_id) notFound();
  const { data: submissions, error: submissionsError } = await supabase.from('submissions')
    .select('id, panel_id, student_name, submitted_at').eq('code_id', assignment.id)
    .order('submitted_at', { ascending: false }).order('id', { ascending: false }).limit(1000);
  if (submissionsError) throw new Error('Could not load submissions.');

  const code = formatSessionCode(assignment.code);
  const active = assignment.revoked_at === null && Date.parse(assignment.expires_at) > currentTime();
  return (
    <>
      <Link className="mb-3 inline-block text-sm text-primary hover:underline" href={`/classes/${assignment.class_id}`}>Zur Klasse</Link>
      <PageHeader title={assignment.label ?? 'Aufgabe'} />
      <div className="grid gap-6">
        <Card>
          <CardHeader title="Sitzungscode" description={active ? `Einlösung und Abgabe bis ${dateTime.format(new Date(assignment.expires_at))}` : 'Die Aufgabe ist für neue Abgaben geschlossen.'} />
          <CardBody>
            <div className="flex items-center gap-3">
              <span className="font-mono text-xl">{code}</span>
              {active ? (
                <>
                  <CopyButton text={code} />
                  <form action={revokeSessionCode}>
                    <input type="hidden" name="id" value={assignment.id} />
                    <Button type="submit" variant="danger" size="sm">Widerrufen</Button>
                  </form>
                </>
              ) : null}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title="Eingegangene Abgaben"
            action={submissions.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <a href={`/assignments/${assignment.id}/export?format=markdown`} download className={buttonClass('secondary', 'sm')}>
                  Markdown exportieren
                </a>
                <a href={`/assignments/${assignment.id}/export?format=csv`} download className={buttonClass('secondary', 'sm')}>
                  CSV exportieren
                </a>
              </div>
            ) : undefined}
          />
          <CardBody>
            {submissions.length === 0 ? <EmptyState title="Noch keine Abgaben" /> : (
              <ul className="divide-y divide-border">
                {submissions.map((submission) => (
                  <li key={submission.id}>
                    <Link className="block py-3 hover:underline" href={`/assignments/${assignment.id}/submissions/${submission.id}`}>
                      <div className="font-medium text-primary">{submission.student_name}</div>
                      <div className="text-sm text-muted-foreground">{submission.panel_id} · {dateTime.format(new Date(submission.submitted_at))}</div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}

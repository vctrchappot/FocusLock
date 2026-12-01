import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { Card, CardBody, PageHeader } from '@/components/ui/card';
import { getContext } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { dateTime } from '@/lib/time';

const Params = z.object({ id: z.uuid(), submissionId: z.uuid() });

export default async function SubmissionPage({ params }: { params: Promise<{ id: string; submissionId: string }> }) {
  const ids = Params.safeParse(await params);
  if (!ids.success) notFound();
  const { current } = await getContext();
  const supabase = await createClient();
  const { data: assignment, error: assignmentError } = await supabase.from('session_codes').select('id')
    .eq('org_id', current.orgId).eq('id', ids.data.id).not('class_id', 'is', null).maybeSingle();
  if (assignmentError) throw new Error('Could not load assignment.');
  if (!assignment) notFound();
  const { data: submission, error } = await supabase.from('submissions').select('student_name, panel_id, submitted_at, body')
    .eq('code_id', assignment.id).eq('id', ids.data.submissionId).maybeSingle();
  if (error) throw new Error('Could not load submission.');
  if (!submission) notFound();
  return (
    <>
      <Link className="mb-3 inline-block text-sm text-primary hover:underline" href={`/assignments/${assignment.id}`}>Zu den Abgaben</Link>
      <PageHeader title={submission.student_name} description={`${submission.panel_id} · ${dateTime.format(new Date(submission.submitted_at))}`} />
      <Card><CardBody><p className="my-3 whitespace-pre-wrap break-words leading-relaxed">{submission.body}</p></CardBody></Card>
    </>
  );
}

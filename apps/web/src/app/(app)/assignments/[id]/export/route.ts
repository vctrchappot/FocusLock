import { formatSessionCode } from '@focuslock/database';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getRouteContext } from '@/lib/session';
import { exportFilename, formatSubmissionsCsv, formatSubmissionsMarkdown } from '@/lib/submissions-export';
import { createClient } from '@/lib/supabase/server';

const FormatSchema = z.enum(['markdown', 'csv']);

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return new NextResponse('Not Found', { status: 404 });

  const format = FormatSchema.safeParse(request.nextUrl.searchParams.get('format') ?? 'markdown');
  if (!format.success) return new NextResponse('Invalid export format.', { status: 400 });

  const context = await getRouteContext();
  if (!context) return new NextResponse('Unauthorized', { status: 401 });

  const supabase = await createClient();
  const { data: assignment, error } = await supabase
    .from('session_codes')
    .select('id, class_id, label, code')
    .eq('org_id', context.current.orgId)
    .eq('id', id.data)
    .maybeSingle();
  if (error) return new NextResponse('Could not load assignment.', { status: 500 });
  if (!assignment?.class_id) return new NextResponse('Not Found', { status: 404 });

  const { data: rows, error: submissionsError } = await supabase
    .from('submissions')
    .select('student_name, panel_id, submitted_at, body')
    .eq('code_id', assignment.id)
    .order('submitted_at', { ascending: true })
    .order('id', { ascending: true })
    .limit(1000);
  if (submissionsError) return new NextResponse('Could not load submissions.', { status: 500 });

  const submissions = rows.map((row) => ({
    studentName: row.student_name,
    panelId: row.panel_id,
    submittedAt: row.submitted_at,
    body: row.body,
  }));

  const filename = exportFilename(assignment.label, format.data);
  const body = format.data === 'csv'
    ? formatSubmissionsCsv(submissions)
    : formatSubmissionsMarkdown(
      { title: assignment.label ?? 'Aufgabe', code: formatSessionCode(assignment.code), exportedAt: new Date() },
      submissions,
    );
  const contentType = format.data === 'csv' ? 'text/csv; charset=utf-8' : 'text/markdown; charset=utf-8';

  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

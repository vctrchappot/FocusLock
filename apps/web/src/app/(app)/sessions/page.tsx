import type { Metadata } from 'next';
import { formatSessionCode } from '@focuslock/database';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/card';
import { Badge, EmptyState } from '@/components/ui/feedback';
import { CopyButton } from '@/components/builder/copy-button';
import { getContext } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { currentTime, dateTime } from '@/lib/time';
import { revokeSessionCode } from './actions';
import { CreateCodeForm } from './create-code-form';

export const metadata: Metadata = { title: 'Sitzungen' };

export default async function SessionsPage({ searchParams }: { searchParams: Promise<{ version?: string }> }) {
  const { version: preselected } = await searchParams;
  const context = await getContext();
  const supabase = await createClient();

  const [{ data: versions }, { data: codes }] = await Promise.all([
    supabase.from('workspace_versions').select('id, version, workspaces(name)').eq('org_id', context.current.orgId).order('published_at', { ascending: false }).limit(100),
    supabase
      .from('session_codes')
      .select('id, code, label, expires_at, revoked_at, max_clients, created_at, workspace_versions(version, workspaces(name)), session_code_clients(count)')
      .eq('org_id', context.current.orgId)
      .order('created_at', { ascending: false })
      .limit(50),
  ]);

  const now = currentTime();
  return (
    <>
      <PageHeader title="Sitzungen" description="Mit einem Sitzungscode öffnen Lernende einen veröffentlichten Arbeitsbereich im FocusLock-Client. Es werden keine Konten für Lernende benötigt." />
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader title="Neuen Code erzeugen" />
          <CardBody>
            <CreateCodeForm
              preselected={preselected}
              versions={(versions ?? []).map((v) => ({ id: v.id, label: `${v.workspaces.name} · Version ${v.version}` }))}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Codes" description="Widerrufene und abgelaufene Codes funktionieren nicht mehr. Bereits geöffnete Sitzungen laufen weiter." />
          <CardBody>
            {(codes ?? []).length === 0 ? (
              <EmptyState title="Noch keine Codes" />
            ) : (
              <ul className="divide-y divide-border">
                {(codes ?? []).map((code) => {
                  const revoked = code.revoked_at !== null;
                  const expired = new Date(code.expires_at).getTime() <= now;
                  const devices = code.session_code_clients[0]?.count ?? 0;
                  const formatted = formatSessionCode(code.code);
                  return (
                    <li key={code.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-base font-semibold tracking-wider">{formatted}</span>
                          {revoked ? <Badge tone="danger">Widerrufen</Badge> : expired ? <Badge>Abgelaufen</Badge> : <Badge tone="success">Aktiv</Badge>}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {code.workspace_versions.workspaces.name} · Version {code.workspace_versions.version}
                          {code.label ? ` · ${code.label}` : ''} · bis {dateTime.format(new Date(code.expires_at))} · {devices} von {code.max_clients} Geräten
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {!revoked && !expired ? <CopyButton text={formatted} /> : null}
                        {!revoked && !expired ? (
                          <form action={revokeSessionCode}>
                            <input type="hidden" name="id" value={code.id} />
                            <Button type="submit" size="sm" variant="danger">
                              Widerrufen
                            </Button>
                          </form>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}

import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClass } from '@/components/ui/button';
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/card';
import { getContext } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { currentTime } from '@/lib/time';

export const metadata: Metadata = { title: 'Übersicht' };

export default async function OverviewPage() {
  const context = await getContext();
  const supabase = await createClient();
  const org = context.current.orgId;
  const nowIso = new Date(currentTime()).toISOString();

  const [workspaces, versions, activeCodes] = await Promise.all([
    supabase.from('workspaces').select('id', { count: 'exact', head: true }).eq('org_id', org).eq('kind', 'workspace'),
    supabase.from('workspace_versions').select('id', { count: 'exact', head: true }).eq('org_id', org),
    supabase.from('session_codes').select('id', { count: 'exact', head: true }).eq('org_id', org).is('revoked_at', null).gt('expires_at', nowIso),
  ]);
  const counts = { workspaces: workspaces.count ?? 0, versions: versions.count ?? 0, codes: activeCodes.count ?? 0 };

  const next =
    counts.workspaces === 0
      ? { text: 'Erstelle deinen ersten Arbeitsbereich aus einer Vorlage.', href: '/workspaces/new', action: 'Arbeitsbereich erstellen' }
      : counts.versions === 0
        ? { text: 'Prüfe deinen Entwurf und veröffentliche ihn als signierte Version.', href: '/workspaces', action: 'Zu den Arbeitsbereichen' }
        : counts.codes === 0
          ? { text: 'Erzeuge einen Sitzungscode, damit Lernende den Arbeitsbereich öffnen können.', href: '/sessions', action: 'Code erzeugen' }
          : null;

  return (
    <>
      <PageHeader title="Übersicht" description={`Willkommen bei ${context.current.orgName}.`} />
      {next ? (
        <Card className="mb-6 border-primary/40 bg-primary-soft">
          <CardBody className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">{next.text}</p>
            <Link href={next.href} className={buttonClass('primary')}>
              {next.action}
            </Link>
          </CardBody>
        </Card>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Arbeitsbereiche" value={counts.workspaces} href="/workspaces" />
        <Stat label="Veröffentlichte Versionen" value={counts.versions} href="/workspaces" />
        <Stat label="Aktive Codes" value={counts.codes} href="/sessions" />
      </div>
      <Card className="mt-6">
        <CardHeader title="So funktioniert es" />
        <CardBody>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
            <li>Im Builder legst du fest, welche Seiten erreichbar sind und was kopiert werden darf.</li>
            <li>Beim Veröffentlichen wird eine unveränderliche, signierte Version erzeugt.</li>
            <li>Mit einem Sitzungscode öffnen Lernende die Version im FocusLock-Client. Konten brauchen sie nicht.</li>
          </ol>
          <p className="mt-4 text-xs text-muted-foreground">FocusLock überwacht nicht und zeichnet weder Bildschirminhalte noch Zwischenablage auf. Die Regeln gelten innerhalb des Clients; auf einem vollständig kontrollierten Gerät sind sie ein Hilfsmittel, keine Garantie.</p>
        </CardBody>
      </Card>
    </>
  );
}

function Stat({ label, value, href }: { label: string; value: number; href: string }) {
  return (
    <Link href={href} className="rounded-panel border border-border bg-surface px-5 py-4 hover:bg-muted">
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{label}</p>
    </Link>
  );
}

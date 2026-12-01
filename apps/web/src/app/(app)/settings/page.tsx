import type { Metadata } from 'next';
import { hasRole } from '@focuslock/database';
import { derivePublicKey } from '@focuslock/policy-bundle';
import { CopyButton } from '@/components/builder/copy-button';
import { buttonClass } from '@/components/ui/button';
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/card';
import { Alert } from '@/components/ui/feedback';
import { buildPublicClientConfig, formatPublicClientConfig } from '@/lib/client-config';
import { backendEnv, signingEnv } from '@/lib/env';
import { getContext } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { AddMemberForm, MemberRow, RenameForm } from './forms';

export const metadata: Metadata = { title: 'Einstellungen' };

export default async function SettingsPage() {
  const context = await getContext();
  const supabase = await createClient();
  const isAdmin = hasRole(context.current.role, 'admin');
  const isOwner = context.current.role === 'owner';

  const { data: memberships } = await supabase.from('memberships').select('user_id, role').eq('org_id', context.current.orgId);
  const ids = (memberships ?? []).map((m) => m.user_id);
  const { data: profiles } = await supabase.from('profiles').select('id, email, display_name').in('id', ids);
  const labelOf = (id: string) => profiles?.find((p) => p.id === id)?.email ?? id;

  const env = backendEnv();
  const signing = signingEnv();
  const publicKey = signing ? await derivePublicKey(signing.privateKey).catch(() => null) : null;
  const clientConfig = signing && publicKey
    ? buildPublicClientConfig({
      url: env.SUPABASE_URL,
      anonKey: env.SUPABASE_ANON_KEY,
      keyId: signing.keyId,
      publicKey,
    })
    : null;
  const clientConfigJson = clientConfig ? formatPublicClientConfig(clientConfig) : null;

  return (
    <>
      <PageHeader title="Einstellungen" description={`Organisation „${context.current.orgName}“`} />
      <div className="flex flex-col gap-6">
        {isAdmin ? (
          <Card>
            <CardHeader title="Organisation" />
            <CardBody>
              <RenameForm name={context.current.orgName} />
            </CardBody>
          </Card>
        ) : null}

        <Card>
          <CardHeader title="Mitglieder" description={isAdmin ? 'Admins verwalten Lehrkräfte; nur Inhaber/innen verwalten Inhaber/innen.' : 'Nur Admins können Mitglieder verwalten.'} />
          <CardBody>
            <ul className="divide-y divide-border">
              {(memberships ?? [])
                .slice()
                .sort((a, b) => labelOf(a.user_id).localeCompare(labelOf(b.user_id), 'de'))
                .map((member) => (
                  <MemberRow
                    key={member.user_id}
                    userId={member.user_id}
                    label={labelOf(member.user_id)}
                    role={member.role}
                    isSelf={member.user_id === context.userId}
                    canGrantOwner={isOwner}
                    editable={member.user_id === context.userId || (isAdmin && (member.role !== 'owner' || isOwner))}
                  />
                ))}
            </ul>
            {isAdmin ? (
              <div className="mt-5 border-t border-border pt-5">
                <AddMemberForm canGrantOwner={isOwner} />
              </div>
            ) : null}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Signatur" description="Veröffentlichte Versionen werden mit diesem Schlüssel signiert. Clients vertrauen nur Konfigurationen, die dazu passen." />
          <CardBody className="flex flex-col gap-3 text-sm">
            {signing && publicKey ? (
              <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[8rem_1fr]">
                <dt className="text-muted-foreground">Schlüsselkennung</dt>
                <dd className="font-mono text-xs break-all">{signing.keyId}</dd>
                <dt className="text-muted-foreground">Öffentlicher Schlüssel</dt>
                <dd className="font-mono text-xs break-all">{publicKey}</dd>
              </dl>
            ) : (
              <Alert tone="warning">Kein Signaturschlüssel eingerichtet. Lokal: <code>pnpm setup:local</code>. Betrieb: <code>FOCUSLOCK_SIGNING_KEY_ID</code> und <code>FOCUSLOCK_SIGNING_PRIVATE_KEY</code> als Server-Secrets setzen.</Alert>
            )}
            <p className="text-xs text-muted-foreground">Der öffentliche Schlüssel gehört in die Konfiguration des Clients (<code>trustedKeys</code>). Der private Schlüssel verlässt den Server nie und wird nicht angezeigt.</p>
          </CardBody>
        </Card>

        {clientConfigJson ? (
          <Card>
            <CardHeader
              title="Desktop-Client konfigurieren"
              description="Öffentliche Verbindungsdaten für den Paketbuild des Desktop-Clients (client-config.json)."
            />
            <CardBody className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="/settings/client-config"
                  download="client-config.json"
                  className={buttonClass('secondary', 'sm')}
                >
                  client-config.json herunterladen
                </a>
                <CopyButton text={clientConfigJson} label="JSON kopieren" />
              </div>
              <pre className="overflow-x-auto rounded-control border border-border bg-muted p-3 font-mono text-xs leading-relaxed">
                {clientConfigJson}
              </pre>
              <p className="text-xs text-muted-foreground">
                Die Datei enthält ausschliesslich öffentliche Serverdaten und den öffentlichen Prüfschlüssel. Sie kann direkt mit <code>--client-config</code> in das Desktop-Bundle verpackt werden.
              </p>
            </CardBody>
          </Card>
        ) : null}
      </div>
    </>
  );
}

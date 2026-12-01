'use client';

import { canonicalize } from '@focuslock/policy-bundle';
import { parseWorkspaceJson } from '@focuslock/policy-schema';
import { Check, Download, KeyRound, Save, Send } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { publishWorkspace, saveAsTemplate, saveDraft } from '@/app/(app)/workspaces/actions';
import { Button, buttonClass } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert, Badge } from '@/components/ui/feedback';
import { Textarea } from '@/components/ui/field';
import { configToModel, modelToConfig, type DraftModel } from '@/lib/builder/model';
import { issueText } from '@/lib/builder/messages';
import { validateConfig } from '@/lib/builder/validate';
import { issuesByPath } from '@/lib/builder/messages';
import { CheckPanel } from './check-panel';
import { HintsSection } from './hints-section';
import { LayoutPreview } from './layout-preview';
import { AccessSection, BrowserSection, ClipboardSection, GeneralSection, LayoutSection } from './sections';

export interface VersionSummary {
  readonly id: string;
  readonly version: number;
  readonly publishedAt: string;
}

interface Props {
  workspaceId: string;
  kind: 'workspace' | 'template';
  initialDraft: unknown;
  /** Config of the newest published version, or null when never published. */
  publishedConfig: unknown;
  versions: readonly VersionSummary[];
  signingConfigured: boolean;
}

const dateFormat = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' });

export function WorkspaceBuilder({ workspaceId, kind, initialDraft, publishedConfig, versions, signingConfigured }: Props) {
  const router = useRouter();
  const [model, setModel] = useState<DraftModel>(() => configToModel(initialDraft));
  const [savedKey, setSavedKey] = useState(() => canonicalize(modelToConfig(configToModel(initialDraft), workspaceId)));
  const [published, setPublished] = useState<string | null>(() => (publishedConfig ? canonicalize(publishedConfig) : null));
  const [message, setMessage] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string[]>([]);

  const config = useMemo(() => modelToConfig(model, workspaceId), [model, workspaceId]);
  const configKey = useMemo(() => canonicalize(config), [config]);
  const validation = useMemo(() => validateConfig(config), [config]);
  const errors = useMemo(() => (validation.ok ? new Map<string, string>() : issuesByPath(validation.issues)), [validation]);
  const dirty = configKey !== savedKey;
  const upToDate = published !== null && published === configKey;

  // Warn before losing unsaved edits.
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (dirtyRef.current) event.preventDefault();
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, []);

  function save(after?: () => void) {
    startTransition(async () => {
      const result = await saveDraft(workspaceId, config);
      if (!result.ok) {
        setMessage({ tone: 'danger', text: result.error });
        return;
      }
      setSavedKey(configKey);
      setMessage({ tone: 'success', text: 'Entwurf gespeichert.' });
      after?.();
    });
  }

  function publish() {
    startTransition(async () => {
      if (dirty) {
        const saved = await saveDraft(workspaceId, config);
        if (!saved.ok) {
          setMessage({ tone: 'danger', text: saved.error });
          return;
        }
        setSavedKey(configKey);
      }
      const result = await publishWorkspace(workspaceId);
      if (!result.ok) {
        setMessage({ tone: 'danger', text: [result.error, ...(result.issues ?? [])].join(' ') });
        return;
      }
      setPublished(configKey);
      setMessage({ tone: 'success', text: `Version ${result.version} veröffentlicht und signiert.` });
      router.refresh();
    });
  }

  function makeTemplate() {
    startTransition(async () => {
      const result = await saveAsTemplate(workspaceId);
      setMessage(result.ok ? { tone: 'success', text: 'Als Vorlage gespeichert. Du findest sie unter „Vorlagen“.' } : { tone: 'danger', text: result.error });
    });
  }

  function importConfig(text: string) {
    const parsed = parseWorkspaceJson(text);
    if (!parsed.ok) {
      setImportError(parsed.issues.map(issueText));
      return;
    }
    setImportError([]);
    setImportText('');
    setModel(configToModel(parsed.workspace));
    setMessage({ tone: 'info', text: 'Importiert. Prüfe die Angaben und speichere den Entwurf.' });
  }

  function download() {
    const blob = new Blob([`${JSON.stringify(config, null, 2)}\n`], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${model.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'arbeitsbereich'}.focuslock.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const isTemplate = kind === 'template';
  const latest = versions[0];

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <div className="flex min-w-0 flex-col gap-5">
        <GeneralSection model={model} onChange={setModel} errors={errors} />
        <HintsSection hints={model.hints} onChange={(hints) => setModel((current) => ({ ...current, hints }))} errors={errors} />
        <LayoutSection model={model} onChange={setModel} errors={errors} />
        <AccessSection model={model} onChange={setModel} errors={errors} />
        <ClipboardSection model={model} onChange={setModel} errors={errors} />
        <BrowserSection model={model} onChange={setModel} />
      </div>

      <aside className="flex flex-col gap-5 lg:sticky lg:top-6 lg:self-start" aria-label="Vorschau und Veröffentlichung">
        <Card>
          <CardBody className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" onClick={() => save()} disabled={pending || !dirty}>
                <Save className="size-4" aria-hidden /> {pending ? 'Wird gespeichert …' : 'Entwurf speichern'}
              </Button>
              {!isTemplate ? (
                <Button onClick={publish} disabled={pending || !validation.ok || !signingConfigured || (upToDate && !dirty)} title={!validation.ok ? 'Behebe zuerst die Hinweise unten' : undefined}>
                  <Send className="size-4" aria-hidden /> Veröffentlichen
                </Button>
              ) : (
                <Badge tone="primary">Vorlage</Badge>
              )}
            </div>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
              {dirty ? (
                'Ungespeicherte Änderungen'
              ) : (
                <>
                  <Check className="size-3.5" aria-hidden /> Entwurf gespeichert
                </>
              )}
              {!isTemplate ? (upToDate ? ' · entspricht Version ' + String(latest?.version ?? '–') : published ? ' · weicht von der veröffentlichten Version ab' : ' · noch nie veröffentlicht') : null}
            </p>
            {!isTemplate && !signingConfigured ? <Alert tone="warning">Der Signaturschlüssel ist nicht eingerichtet. Veröffentlichen ist deshalb deaktiviert.</Alert> : null}
            {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Vorschau" />
          <CardBody>
            <LayoutPreview model={model} />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Prüfung" description="Dieselbe Prüfung nutzt der Client beim Laden." />
          <CardBody>
            <CheckPanel validation={validation} />
          </CardBody>
        </Card>

        {!isTemplate ? (
          <Card>
            <CardHeader title="Veröffentlichte Versionen" description="Versionen sind unveränderlich und signiert." />
            <CardBody className="flex flex-col gap-3">
              {versions.length === 0 ? <p className="text-sm text-muted-foreground">Noch keine Version.</p> : null}
              <ul className="flex flex-col gap-2">
                {versions.map((v) => (
                  <li key={v.id} className="flex items-center justify-between gap-2 text-sm">
                    <span>
                      <span className="font-medium">Version {v.version}</span> <span className="text-xs text-muted-foreground">{dateFormat.format(new Date(v.publishedAt))}</span>
                    </span>
                    <Link href={`/sessions?version=${v.id}`} className={buttonClass('secondary', 'sm')}>
                      <KeyRound className="size-3.5" aria-hidden /> Code
                    </Link>
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>
        ) : null}

        <Card>
          <CardHeader title="Austausch" description="Als Datei sichern oder aus JSON übernehmen." />
          <CardBody className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={download}>
                <Download className="size-3.5" aria-hidden /> JSON exportieren
              </Button>
              {!isTemplate ? (
                <Button size="sm" onClick={makeTemplate} disabled={pending}>
                  Als Vorlage speichern
                </Button>
              ) : null}
            </div>
            <details>
              <summary className="cursor-pointer text-sm text-muted-foreground">JSON importieren</summary>
              <div className="mt-2 flex flex-col gap-2">
                <Textarea rows={6} spellCheck={false} aria-label="Konfiguration als JSON" placeholder="{ &quot;schemaVersion&quot;: 1, … }" value={importText} onChange={(e) => setImportText(e.target.value)} />
                <input
                  type="file"
                  accept="application/json,.json"
                  aria-label="JSON-Datei auswählen"
                  className="text-xs"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void file.text().then((text) => setImportText(text));
                  }}
                />
                <Button size="sm" disabled={importText.trim() === ''} onClick={() => importConfig(importText)}>
                  Übernehmen
                </Button>
                {importError.length > 0 ? (
                  <Alert tone="danger">
                    <p className="font-medium">Die Datei ist nicht gültig:</p>
                    <ul className="mt-1 list-disc pl-4">
                      {importError.slice(0, 6).map((text, i) => (
                        <li key={i}>{text}</li>
                      ))}
                    </ul>
                  </Alert>
                ) : null}
              </div>
            </details>
          </CardBody>
        </Card>
      </aside>
    </div>
  );
}

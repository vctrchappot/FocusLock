'use client';

import { DEFAULT_RESOURCE_TYPES } from '@focuslock/policy-schema';
import type { OriginDependency } from '@focuslock/workspace-engine';
import { AlertTriangle, Check, CheckCircle2, Globe, LoaderCircle, Plus } from 'lucide-react';
import { useState, useTransition } from 'react';
import { checkHostDependencies } from '@/app/(app)/workspaces/actions';
import { Button } from '@/components/ui/button';
import { Alert, Badge } from '@/components/ui/feedback';
import type { PanelHostCheckResult } from '@/lib/builder/host-check';
import { modelToConfig, withOriginAllowed, type DraftModel } from '@/lib/builder/model';

const DEFAULT_TYPE_SET = new Set<string>(DEFAULT_RESOURCE_TYPES);

const RESOURCE_TYPE_LABEL: Record<string, string> = {
  mainFrame: 'Weiterleitung',
  subFrame: 'Eingebettete Frames',
  stylesheet: 'Stylesheets',
  script: 'Skripte',
  image: 'Bilder',
  font: 'Schriften',
  object: 'Objekte',
  xhr: 'Datenabrufe',
  ping: 'Pings',
  cspReport: 'CSP-Berichte',
  media: 'Audio/Video',
  webSocket: 'WebSockets',
  other: 'Sonstiges',
};

function canQuickAllow(dep: OriginDependency): boolean {
  if (!dep.isHttpOrigin || dep.reason !== 'no-matching-rule') return false;
  if (dep.kind === 'navigation') return true;
  return dep.resourceTypes.every((type) => DEFAULT_TYPE_SET.has(type));
}

function blockHint(dep: OriginDependency): string | null {
  if (dep.reason === 'denied-by-rule') return 'Durch Sperrregel blockiert';
  if (dep.reason === 'scheme-not-allowed') return 'Adresstyp nicht erlaubt';
  if (dep.kind === 'resource' && !dep.resourceTypes.every((type) => DEFAULT_TYPE_SET.has(type))) {
    return 'Erfordert manuelle Freigabe unter „Erweitert: Ressourcentypen“';
  }
  return null;
}

export function HostCheckPanel({ model, onChange }: { model: DraftModel; onChange: (next: DraftModel) => void }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<readonly PanelHostCheckResult[] | null>(null);

  const hasValidStartUrl = model.panels.some((panel) => panel.type === 'website' && panel.url.trim().startsWith('http'));

  function runCheck() {
    setError(null);
    startTransition(async () => {
      const response = await checkHostDependencies(modelToConfig(model, 'host-check'));
      if (!response.ok) {
        setError(response.error);
        setResults(null);
        return;
      }
      setResults(response.results);
    });
  }

  return (
    <div className="rounded-control border border-border bg-muted/40 p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium">Host-Abhängigkeiten prüfen</h3>
          <p className="text-xs text-muted-foreground">
            Ruft die Start-Adresse(n) einmalig ab und zeigt blockierte Weiterleitungen, Bilder, Stylesheets und Skripte fremder Hosts.
          </p>
        </div>
        <Button size="sm" onClick={runCheck} disabled={pending || !hasValidStartUrl}>
          {pending ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <Globe className="size-3.5" aria-hidden />}
          {pending ? 'Prüfe …' : 'Abhängigkeiten prüfen'}
        </Button>
      </div>

      {error ? (
        <div className="mt-3">
          <Alert tone="danger">{error}</Alert>
        </div>
      ) : null}

      {results ? (
        <div className="mt-3 flex flex-col gap-3" data-testid="host-check-results">
          {results.map((panel) => {
            const blocked = panel.dependencies.filter((dep) => !dep.allowed);
            const allowed = panel.dependencies.filter((dep) => dep.allowed);

            return (
              <div key={panel.panelId} className="rounded-control border border-border bg-surface p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">
                    {panel.panelTitle} <span className="font-mono text-xs font-normal text-muted-foreground">{panel.startUrl}</span>
                  </p>
                  {panel.ok ? (
                    <Badge tone={blocked.length === 0 ? 'success' : 'warning'}>
                      HTTP {panel.status} · {blocked.length === 0 ? 'Keine blockierten Hosts gefunden' : `${blocked.length} blockiert`}
                    </Badge>
                  ) : (
                    <Badge tone="danger">Abruf fehlgeschlagen</Badge>
                  )}
                </div>

                {!panel.ok ? <p className="mt-2 text-xs text-danger">{panel.error}</p> : null}

                {panel.ok && panel.nonHtml ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Antwort ist kein HTML-Dokument ({panel.contentType ?? 'unbekannt'}); es wurden nur Weiterleitungen geprüft.
                  </p>
                ) : null}

                {panel.ok && blocked.length === 0 && !panel.nonHtml ? (
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-success">
                    <CheckCircle2 className="size-3.5" aria-hidden /> Alle gefundenen statischen Hosts sind durch die aktuellen Regeln abgedeckt.
                  </p>
                ) : null}

                {panel.ok && blocked.length > 0 ? (
                  <ul className="mt-2.5 flex flex-col gap-2">
                    {blocked.map((dep) => {
                      const quick = canQuickAllow(dep);
                      const alreadyAdded = quick && withOriginAllowed(model, dep.kind, dep.origin) === model;
                      const hint = blockHint(dep);
                      const typesLabel = dep.resourceTypes.map((type) => RESOURCE_TYPE_LABEL[type] ?? type).join(', ');
                      return (
                        <li
                          key={`${dep.kind}-${dep.origin}-${dep.resourceTypes.join(',')}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-warning-soft px-2.5 py-2"
                        >
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 font-mono text-xs font-medium text-foreground">
                              <AlertTriangle className="size-3.5 shrink-0 text-warning" aria-hidden />
                              <span className="break-all">{dep.origin}</span>
                            </p>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {dep.kind === 'navigation' ? 'Weiterleitung' : typesLabel} ({dep.count}×)
                              {hint ? ` · ${hint}` : ''}
                            </p>
                          </div>
                          {quick ? (
                            <Button
                              size="sm"
                              disabled={alreadyAdded}
                              onClick={() => onChange(withOriginAllowed(model, dep.kind, dep.origin))}
                            >
                              {alreadyAdded ? (
                                <>
                                  <Check className="size-3.5" aria-hidden /> Hinzugefügt
                                </>
                              ) : (
                                <>
                                  <Plus className="size-3.5" aria-hidden /> {dep.kind === 'navigation' ? 'Als Seite erlauben' : 'Als Ressource erlauben'}
                                </>
                              )}
                            </Button>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                ) : null}

                {panel.ok && allowed.length > 0 ? (
                  <p className="mt-2.5 text-xs text-muted-foreground">
                    Bereits erlaubt: {allowed.map((dep) => dep.origin).join(', ')}
                  </p>
                ) : null}
              </div>
            );
          })}
          <p className="text-xs text-muted-foreground">
            Prüft die geladene HTML-Antwort und Weiterleitungen; per JavaScript nachgeladene Hosts erscheinen erst im Client.
          </p>
        </div>
      ) : null}
    </div>
  );
}

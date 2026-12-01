'use client';

import { ArrowDownUp, Plus, Trash2, Wand2 } from 'lucide-react';
import { DEFAULT_RESOURCE_TYPES, RESOURCE_TYPES } from '@focuslock/policy-schema';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { cn } from '@/lib/cn';
import { PANEL_COUNT, withLayoutType, withPanelOriginsAllowed, withPanelType, type DraftModel, type LayoutType, type PanelModel, type RuleModel, type TransferMode, type TransferModel } from '@/lib/builder/model';
import { HostCheckPanel } from './host-check-panel';

interface SectionProps {
  model: DraftModel;
  onChange: (next: DraftModel) => void;
  errors: ReadonlyMap<string, string>;
}

// ---------------------------------------------------------------------------------------------
// General
// ---------------------------------------------------------------------------------------------

export function GeneralSection({ model, onChange, errors }: SectionProps) {
  return (
    <Card>
      <CardHeader title="Allgemein" description="Name und Rahmen der Sitzung." />
      <CardBody className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Name" error={errors.get('name')}>
            {(props) => <Input {...props} value={model.name} maxLength={120} onChange={(e) => onChange({ ...model, name: e.target.value })} />}
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Beschreibung" hint="Wird den Lernenden im Client angezeigt." error={errors.get('description')}>
            {(props) => <Textarea {...props} rows={3} value={model.description} maxLength={2000} onChange={(e) => onChange({ ...model, description: e.target.value })} />}
          </Field>
        </div>
        <Field label="Modus" hint="Beschreibt die Absicht. Das Verhalten legen die Regeln unten fest.">
          {(props) => (
            <Select {...props} value={model.session.mode} onChange={(e) => onChange({ ...model, session: { ...model.session, mode: e.target.value === 'guided' ? 'guided' : 'focused' } })}>
              <option value="focused">Fokussiert</option>
              <option value="guided">Angeleitet</option>
            </Select>
          )}
        </Field>
        <Field label="Dauer in Minuten" hint="Leer lassen für keine Zeitbegrenzung." error={errors.get('session.durationMinutes')}>
          {(props) => (
            <Input
              {...props}
              type="number"
              min={1}
              max={1440}
              inputMode="numeric"
              value={model.session.durationMinutes ?? ''}
              onChange={(e) => onChange({ ...model, session: { ...model.session, durationMinutes: e.target.value === '' ? null : Number(e.target.value) } })}
            />
          )}
        </Field>
      </CardBody>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// Layout and panels
// ---------------------------------------------------------------------------------------------

const LAYOUTS: ReadonlyArray<{ type: LayoutType; label: string }> = [
  { type: 'single', label: 'Ein Bereich' },
  { type: 'horizontal-split', label: 'Nebeneinander' },
  { type: 'vertical-split', label: 'Untereinander' },
];

export function LayoutSection({ model, onChange, errors }: SectionProps) {
  const updatePanel = (index: number, patch: Partial<PanelModel>) => onChange({ ...model, panels: model.panels.map((p, i) => (i === index ? { ...p, ...patch } : p)) });
  const split = PANEL_COUNT[model.layout.type] === 2;
  return (
    <Card>
      <CardHeader title="Layout und Bereiche" description="Was die Lernenden sehen: eine Webseite, ein Dokument oder beides." />
      <CardBody className="flex flex-col gap-5">
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Anordnung</legend>
          <div className="flex flex-wrap gap-2">
            {LAYOUTS.map(({ type, label }) => (
              <label key={type} className={cn('flex cursor-pointer items-center gap-2 rounded-control border px-3 py-1.5 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring', model.layout.type === type ? 'border-primary bg-primary-soft' : 'border-border-strong hover:bg-muted')}>
                <input type="radio" name="layout-type" className="sr-only" checked={model.layout.type === type} onChange={() => onChange(withLayoutType(model, type))} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>

        {split ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={`Größe des ersten Bereichs: ${Math.round(model.layout.initialRatio * 100)} %`} error={errors.get('layout.initialRatio')}>
              {(props) => <input {...props} type="range" min={15} max={85} step={5} value={Math.round(model.layout.initialRatio * 100)} onChange={(e) => onChange({ ...model, layout: { ...model.layout, initialRatio: Number(e.target.value) / 100 } })} className="w-full accent-[var(--primary)]" />}
            </Field>
            <label className="flex items-center gap-2 self-end text-sm">
              <input type="checkbox" checked={model.layout.resizable} onChange={(e) => onChange({ ...model, layout: { ...model.layout, resizable: e.target.checked } })} />
              Lernende dürfen die Trennlinie verschieben
            </label>
          </div>
        ) : null}

        <div className="flex flex-col gap-3">
          {model.panels.map((panel, index) => (
            <div key={`${panel.id}-${index}`} className="rounded-control border border-border p-3">
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="text-sm font-medium">Bereich {index + 1}</p>
                {split && index === 0 ? (
                  <Button size="sm" variant="ghost" onClick={() => onChange({ ...model, panels: [model.panels[1], model.panels[0]].filter((p): p is PanelModel => p !== undefined) })}>
                    <ArrowDownUp className="size-3.5" aria-hidden /> Bereiche tauschen
                  </Button>
                ) : null}
              </div>
              <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
                <Field label="Art">
                  {(props) => (
                    <Select {...props} value={panel.type} onChange={(e) => onChange(withPanelType(model, index, e.target.value === 'website' ? 'website' : 'document'))}>
                      <option value="website">Webseite</option>
                      <option value="document">Dokument</option>
                    </Select>
                  )}
                </Field>
                <Field label="Titel" error={errors.get(`panels.${index}.title`)}>
                  {(props) => <Input {...props} value={panel.title} maxLength={80} onChange={(e) => updatePanel(index, { title: e.target.value })} />}
                </Field>
                {panel.type === 'website' ? (
                  <div className="sm:col-span-2">
                    <Field label="Start-Adresse" hint="Diese Seite öffnet sich zuerst. Sie muss unter „Zugriff“ freigegeben sein." error={errors.get(`panels.${index}.url`)}>
                      {(props) => <Input {...props} type="url" inputMode="url" placeholder="https://" value={panel.url} onChange={(e) => updatePanel(index, { url: e.target.value })} />}
                    </Field>
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
        {errors.get('panels') ? <p className="text-xs text-danger">{errors.get('panels')}</p> : null}
      </CardBody>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// Network access
// ---------------------------------------------------------------------------------------------

const RESOURCE_TYPE_LABEL: Record<string, string> = {
  mainFrame: 'Hauptseite',
  subFrame: 'Eingebettete Frames',
  stylesheet: 'Stylesheets',
  script: 'Skripte',
  image: 'Bilder',
  font: 'Schriften',
  object: 'Objekte',
  xhr: 'Datenabrufe',
  ping: 'Pings',
  cspReport: 'CSP-Berichte',
  media: 'Audio und Video',
  webSocket: 'WebSockets',
  other: 'Sonstiges',
};

function RuleEditor({ title, description, rules, onChange, resource, errorPrefix, errors }: { title: string; description: string; rules: RuleModel[]; onChange: (next: RuleModel[]) => void; resource: boolean; errorPrefix: string; errors: ReadonlyMap<string, string> }) {
  const update = (index: number, patch: Partial<RuleModel>) => onChange(rules.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  return (
    <div>
      <div className="mb-2 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium">{title}</h3>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        <Button size="sm" onClick={() => onChange([...rules, { effect: 'allow', origin: '', paths: [], resourceTypes: [], rest: {} }])}>
          <Plus className="size-3.5" aria-hidden /> Regel
        </Button>
      </div>
      {rules.length === 0 ? <p className="rounded-control border border-dashed border-border-strong px-3 py-2 text-sm text-muted-foreground">Keine Regel: alles wird blockiert.</p> : null}
      <ul className="flex flex-col gap-2">
        {rules.map((rule, index) => {
          const effective = rule.resourceTypes.length > 0 ? rule.resourceTypes : [...DEFAULT_RESOURCE_TYPES];
          return (
            <li key={index} className="rounded-control border border-border p-3">
              <div className="grid gap-3 sm:grid-cols-[8rem_1fr_auto]">
                <Field label="Wirkung">
                  {(props) => (
                    <Select {...props} value={rule.effect} onChange={(e) => update(index, { effect: e.target.value === 'deny' ? 'deny' : 'allow' })}>
                      <option value="allow">Erlauben</option>
                      <option value="deny">Sperren</option>
                    </Select>
                  )}
                </Field>
                <Field label="Quelle" hint="Zum Beispiel https://de.wikipedia.org oder https://*.beispiel.de" error={errors.get(`${errorPrefix}.${index}.origin`)}>
                  {(props) => <Input {...props} value={rule.origin} spellCheck={false} autoCapitalize="off" onChange={(e) => update(index, { origin: e.target.value })} />}
                </Field>
                <Button size="sm" variant="ghost" className="self-end" aria-label={`Regel ${index + 1} entfernen`} onClick={() => onChange(rules.filter((_, i) => i !== index))}>
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              </div>
              <div className="mt-3">
                <Field label="Pfade (optional)" hint="Ein Pfad pro Zeile, zum Beispiel /wiki/*. Leer: alle Pfade dieser Quelle." error={errors.get(`${errorPrefix}.${index}.paths`)}>
                  {(props) => <Textarea {...props} rows={2} spellCheck={false} value={rule.paths.join('\n')} onChange={(e) => update(index, { paths: e.target.value.split('\n') })} />}
                </Field>
              </div>
              {resource ? (
                <details className="mt-3 text-sm">
                  <summary className="cursor-pointer text-muted-foreground">Erweitert: Ressourcentypen</summary>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
                    {RESOURCE_TYPES.map((type) => (
                      <label key={type} className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={effective.includes(type)}
                          onChange={(e) => {
                            const next = e.target.checked ? [...effective, type] : effective.filter((t) => t !== type);
                            const isDefault = next.length === DEFAULT_RESOURCE_TYPES.length && DEFAULT_RESOURCE_TYPES.every((t) => next.includes(t));
                            update(index, { resourceTypes: isDefault ? [] : next });
                          }}
                        />
                        {RESOURCE_TYPE_LABEL[type] ?? type}
                      </label>
                    ))}
                  </div>
                </details>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function AccessSection({ model, onChange, errors }: SectionProps) {
  const hasWebsite = model.panels.some((p) => p.type === 'website');
  const completed = withPanelOriginsAllowed(model);
  return (
    <Card>
      <CardHeader
        title="Zugriff"
        description="Alles, was nicht ausdrücklich erlaubt ist, wird blockiert. „Sperren“ gewinnt immer gegen „Erlauben“."
        action={
          hasWebsite ? (
            <Button size="sm" disabled={completed === model} onClick={() => onChange(completed)} title="Erlaubt die Quellen der Start-Adressen, falls noch nicht geschehen">
              <Wand2 className="size-3.5" aria-hidden /> Aus Start-Adressen ableiten
            </Button>
          ) : undefined
        }
      />
      <CardBody className="flex flex-col gap-6">
        <RuleEditor title="Seiten aufrufen" description="Welche Adressen die Lernenden öffnen dürfen." rules={model.navigation} resource={false} errorPrefix="policy.network.navigation" errors={errors} onChange={(navigation) => onChange({ ...model, navigation })} />
        <RuleEditor title="Inhalte laden" description="Woher geöffnete Seiten Bilder, Skripte und Daten laden dürfen." rules={model.resources} resource errorPrefix="policy.network.resources" errors={errors} onChange={(resources) => onChange({ ...model, resources })} />
        {hasWebsite ? <HostCheckPanel model={model} onChange={onChange} /> : null}
        <p className="text-xs text-muted-foreground">Pop-ups, Downloads und Datei-Uploads sind immer gesperrt, und jede Weiterleitung wird erneut geprüft.</p>
      </CardBody>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// Clipboard
// ---------------------------------------------------------------------------------------------

const MODE_LABEL: Record<TransferMode, string> = {
  disabled: 'Nicht erlaubt',
  'word-limit': 'Wortgrenze',
  'character-limit': 'Zeichengrenze',
  unrestricted: 'Unbegrenzt',
};

function TransferEditor({ label, hint, value, onChange, errorPrefix, errors }: { label: string; hint: string; value: TransferModel; onChange: (next: TransferModel) => void; errorPrefix: string; errors: ReadonlyMap<string, string> }) {
  const limited = value.mode === 'word-limit' || value.mode === 'character-limit';
  return (
    <div className="grid gap-3 sm:grid-cols-[1fr_1fr]">
      <Field label={label} hint={hint}>
        {(props) => (
          <Select {...props} value={value.mode} onChange={(e) => onChange({ ...value, mode: e.target.value as TransferMode })}>
            {(Object.keys(MODE_LABEL) as TransferMode[]).map((mode) => (
              <option key={mode} value={mode}>
                {MODE_LABEL[mode]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {limited ? (
        <Field label={value.mode === 'word-limit' ? 'Wörter pro Vorgang' : 'Zeichen pro Vorgang'} error={errors.get(`${errorPrefix}.maxWords`) ?? errors.get(`${errorPrefix}.maxCharacters`)}>
          {(props) => <Input {...props} type="number" min={1} inputMode="numeric" value={value.limit} onChange={(e) => onChange({ ...value, limit: Number(e.target.value) })} />}
        </Field>
      ) : null}
    </div>
  );
}

export function ClipboardSection({ model, onChange, errors }: SectionProps) {
  const { clipboard } = model;
  return (
    <Card>
      <CardHeader title="Zwischenablage" description="Was aus Quellen übernommen und im Dokument verschoben werden darf." />
      <CardBody className="flex flex-col gap-5">
        <TransferEditor label="Aus Quelle ins Dokument" hint="Text, der auf einer Webseite markiert wurde." value={clipboard.sourceToEditor} errorPrefix="policy.clipboard.sourceToEditor" errors={errors} onChange={(sourceToEditor) => onChange({ ...model, clipboard: { ...clipboard, sourceToEditor } })} />
        <TransferEditor label="Innerhalb des Dokuments" hint="Eigenen Text kopieren, ausschneiden und einfügen." value={clipboard.editorToEditor} errorPrefix="policy.clipboard.editorToEditor" errors={errors} onChange={(editorToEditor) => onChange({ ...model, clipboard: { ...clipboard, editorToEditor } })} />
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr]">
          <label className="flex items-center gap-2 self-end text-sm">
            <input type="checkbox" checked={clipboard.budgetEnabled} onChange={(e) => onChange({ ...model, clipboard: { ...clipboard, budgetEnabled: e.target.checked } })} />
            Gesamtbudget für Übernahmen aus Quellen
          </label>
          {clipboard.budgetEnabled ? (
            <Field label="Wörter pro Sitzung" error={errors.get('policy.clipboard.sessionBudget.words')}>
              {(props) => <Input {...props} type="number" min={1} inputMode="numeric" value={clipboard.budgetWords} onChange={(e) => onChange({ ...model, clipboard: { ...clipboard, budgetWords: Number(e.target.value) } })} />}
            </Field>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground">Die Systemzwischenablage wird nie gelesen. Die Regeln gelten nur innerhalb des FocusLock-Clients.</p>
      </CardBody>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// Browser
// ---------------------------------------------------------------------------------------------

export function BrowserSection({ model, onChange }: Pick<SectionProps, 'model' | 'onChange'>) {
  return (
    <Card>
      <CardHeader title="Browser" description="Zusätzliche Fähigkeiten von Webseiten. Alles Weitere ist ausgeschaltet." />
      <CardBody className="flex flex-col gap-2.5 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={model.fullscreen} onChange={(e) => onChange({ ...model, fullscreen: e.target.checked })} />
          Vollbild für Webseiten erlauben (zum Beispiel für Videos)
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={model.pointerLock} onChange={(e) => onChange({ ...model, pointerLock: e.target.checked })} />
          Mauszeiger-Sperre erlauben (für interaktive Simulationen)
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={model.devTools} onChange={(e) => onChange({ ...model, devTools: e.target.checked })} />
          Entwicklerwerkzeuge erlauben <span className="text-xs text-warning">(schwächt die Kontrolle)</span>
        </label>
        <p className="mt-1 text-xs text-muted-foreground">Kamera, Mikrofon, Standort, Benachrichtigungen und Bildschirmfreigabe sind immer gesperrt.</p>
      </CardBody>
    </Card>
  );
}

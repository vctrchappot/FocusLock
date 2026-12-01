import { MAX_HINT_DELAY_MINUTES, MAX_HINT_TEXT_LENGTH, MAX_HINT_TITLE_LENGTH, MAX_TIMED_HINTS } from '@focuslock/policy-schema';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Input, Textarea } from '@/components/ui/field';
import type { HintModel } from '@/lib/builder/model';

export function HintsSection({ hints, errors, onChange }: {
  hints: readonly HintModel[];
  errors: ReadonlyMap<string, string>;
  onChange: (hints: HintModel[]) => void;
}) {
  function update(id: string, patch: Partial<HintModel>) {
    onChange(hints.map((hint) => hint.id === id ? { ...hint, ...patch } : hint));
  }

  return (
    <Card>
      <CardHeader title="Zeitgesteuerte Hinweise" description="Der Desktop-Client gibt die Hinweise nach der eingestellten Zeit seit dem Sitzungsstart frei." />
      <CardBody className="grid gap-4">
        {hints.map((hint, index) => (
          <fieldset key={hint.id} className="grid gap-3 rounded-control border border-border px-3 pb-3">
            <legend className="px-1 text-sm font-semibold">Hinweis {index + 1}</legend>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
              <Field label="Titel des Hinweises" error={errors.get(`hints.${index}.title`)}>
                {(props) => <Input {...props} value={hint.title} maxLength={MAX_HINT_TITLE_LENGTH} onChange={(event) => update(hint.id, { title: event.target.value })} />}
              </Field>
              <Field label="Ab Minute" hint="0 bedeutet sofort." error={errors.get(`hints.${index}.afterMinutes`)}>
                {(props) => <Input {...props} type="number" min={0} max={MAX_HINT_DELAY_MINUTES} step={1} value={hint.afterMinutes ?? ''}
                  onChange={(event) => update(hint.id, { afterMinutes: Number.isFinite(event.target.valueAsNumber) ? event.target.valueAsNumber : null })} />}
              </Field>
            </div>
            <Field label="Hinweistext" error={errors.get(`hints.${index}.text`)}>
              {(props) => <Textarea {...props} rows={3} value={hint.text} maxLength={MAX_HINT_TEXT_LENGTH} onChange={(event) => update(hint.id, { text: event.target.value })} />}
            </Field>
            <div>
              <Button type="button" size="sm" variant="ghost" aria-label={`Hinweis ${index + 1} entfernen`}
                onClick={() => onChange(hints.filter((entry) => entry.id !== hint.id))}>
                <Trash2 className="size-4" aria-hidden /> Entfernen
              </Button>
            </div>
          </fieldset>
        ))}
        <div>
          <Button type="button" variant="secondary" size="sm" disabled={hints.length >= MAX_TIMED_HINTS}
            onClick={() => onChange([...hints, { id: crypto.randomUUID(), afterMinutes: 10, title: '', text: '' }])}>
            <Plus className="size-4" aria-hidden /> Hinweis hinzufügen
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

import { useState, type SubmitEvent } from 'react';
import type { SubmissionResult } from '../../shared/ipc';
import type { Research } from '../../shared/payloads';
import { submissionMessages as messages } from '../messages';

export function DocumentSubmission(props: { panelId: string; text: string; submitted: boolean }) {
  const [studentName, setStudentName] = useState('');
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<SubmissionResult | null>(null);
  const [sources, setSources] = useState<Research['sources']>([]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const empty = props.text.trim().length === 0;

  async function refreshSources(): Promise<void> {
    setLoading(true);
    setLoadError(false);
    try {
      const { sources } = await window.focuslock.loadResearch();
      setSources(sources);
      setSelected((current) => new Set(sources.filter((source) => current.has(source.id)).map((source) => source.id)));
    } catch {
      setSources([]);
      setSelected(new Set());
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }

  function toggleSource(id: string, checked: boolean): void {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || loading || empty) return;
    setPending(true);
    setResult(null);
    try {
      const sourceIds = sources.filter((source) => selected.has(source.id)).map((source) => source.id);
      const outcome = await window.focuslock.submitDocument({ panelId: props.panelId, text: props.text, studentName, sourceIds });
      setResult(outcome);
      if (outcome === 'sources_unavailable') await refreshSources();
    } catch {
      setResult('unavailable');
    } finally {
      setPending(false);
    }
  }

  if (props.submitted || result === 'submitted' || result === 'already_submitted') {
    return <p className="border-t border-border px-3 py-2 text-sm text-success" role="status">{messages.submitted}</p>;
  }

  return (
    <details className="max-h-[45%] shrink-0 overflow-y-auto border-t border-border px-3 py-2 text-sm"
      onToggle={(event) => { if (event.currentTarget.open) void refreshSources(); }}>
      <summary className="cursor-pointer font-medium">{messages.open}</summary>
      <form onSubmit={(event) => void submit(event)} className="mt-2 grid gap-3">
        <label className="grid max-w-xs gap-1">
          {messages.name}
          <input className="rounded-control border border-border bg-background px-2 py-1" autoComplete="off"
            value={studentName} onChange={(event) => setStudentName(event.target.value)} required maxLength={120} disabled={pending} />
        </label>
        {loading ? <p role="status" className="text-xs text-muted-foreground">{messages.loadingSources}</p> : null}
        {loadError ? <p role="status" className="text-xs text-muted-foreground">{messages.loadSourcesFailed}</p> : null}
        {!loading && sources.length > 0 ? (
          <fieldset disabled={pending} className="min-w-0">
            <legend className="text-sm font-medium">{messages.sources}</legend>
            <div className="mt-1 grid gap-1">
              {sources.map((source) => (
                <label key={source.id} className="flex items-start gap-2 rounded-control border border-border px-2 py-1.5">
                  <input type="checkbox" className="mt-0.5" checked={selected.has(source.id)}
                    onChange={(event) => toggleSource(source.id, event.target.checked)} />
                  <span className="min-w-0 select-none">
                    <span className="block break-words">{source.title}</span>
                    <span className="block break-all text-xs text-muted-foreground">{source.url}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
        <div>
          <button type="submit" disabled={pending || loading || empty || !studentName.trim()} className="rounded-control bg-foreground px-3 py-1 text-background disabled:opacity-50">
            {pending ? messages.sending : messages.confirm}
          </button>
        </div>
        {empty ? <p className="text-muted-foreground">{messages.empty}</p> : null}
        {result ? <p role="alert" className="text-danger">{messages[result]}</p> : null}
      </form>
    </details>
  );
}

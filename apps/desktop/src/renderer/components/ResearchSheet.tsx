import { classifyBlockedBeforeInput, type BlockedInputReason } from '@focuslock/tool-document';
import { useCallback, useEffect, useState } from 'react';
import type { SiteState } from '../../shared/ipc';
import { MAX_RESEARCH_NOTE_LENGTH, type Research, type ResearchUpdatePayload } from '../../shared/payloads';
import { researchMessages as messages } from '../messages';
import { Sheet } from './Sheet';

const buttonClass = 'rounded-control border border-border px-2.5 py-1.5 text-xs enabled:hover:bg-muted disabled:opacity-50';

export function ResearchSheet({ open, sites, onInputBlocked, onClose }: {
  open: boolean;
  sites: ReadonlyMap<string, SiteState>;
  onInputBlocked: (input: BlockedInputReason) => void;
  onClose: () => void;
}): React.JSX.Element | null {
  const [research, setResearch] = useState<Research | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    window.focuslock.loadResearch().then(
      (data) => { if (active) setResearch(data); },
      () => { if (active) setError(messages.loadFailed); },
    );
    return () => { active = false; };
  }, [open]);

  const guardNote = useCallback(
    (element: HTMLTextAreaElement | null) => {
      if (!element) return;
      const listener = (event: InputEvent): void => {
        const blocked = classifyBlockedBeforeInput(event, { internalDrag: false });
        if (!blocked) return;
        event.preventDefault();
        onInputBlocked(blocked);
      };
      element.addEventListener('beforeinput', listener);
      return () => element.removeEventListener('beforeinput', listener);
    },
    [onInputBlocked],
  );

  async function update(payload: ResearchUpdatePayload): Promise<void> {
    setPending(true);
    setError('');
    try {
      const result = await window.focuslock.updateResearch(payload);
      if (!result.ok) {
        setError(messages[result.reason]);
        return;
      }
      setResearch(result.research);
      if (payload.action === 'save-note') {
        setDraft(null);
        setSaved(true);
      }
    } catch {
      setError(messages.saveFailed);
    } finally {
      setPending(false);
    }
  }

  async function openSource(id: string): Promise<void> {
    setPending(true);
    setError('');
    try {
      if (await window.focuslock.openResearchSource(id)) onClose();
      else setError(messages.openFailed);
    } catch {
      setError(messages.openFailed);
    } finally {
      setPending(false);
    }
  }

  if (!open) return null;
  const availableSites = [...sites.values()].filter((site): site is SiteState & { host: string } => site.host !== null && !site.loading);

  return (
    <Sheet title={messages.title} onClose={onClose} testId="research-sheet">
      {error ? <p role="alert" className="mb-3 text-sm text-danger">{error}</p> : null}
      {research ? (
        <div className="grid gap-5" onCopy={(event) => event.preventDefault()}>
          <section className="grid gap-2">
            <label htmlFor="research-note" className="text-sm font-semibold">{messages.note}</label>
            <textarea
              ref={guardNote}
              id="research-note"
              className="min-h-24 w-full resize-y rounded-control border border-border px-3 py-2 text-sm"
              value={draft ?? research.note}
              maxLength={MAX_RESEARCH_NOTE_LENGTH}
              readOnly={pending}
              spellCheck={false}
              onChange={(event) => {
                setDraft(event.target.value);
                setSaved(false);
              }}
              onPaste={(event) => event.preventDefault()}
              onDrop={(event) => event.preventDefault()}
              onDragStart={(event) => event.preventDefault()}
              onCut={(event) => event.preventDefault()}
            />
            <div className="flex items-center gap-3">
              <button type="button" className={buttonClass} disabled={pending || draft === null || draft === research.note}
                onClick={() => { if (draft !== null) void update({ action: 'save-note', note: draft }); }}>
                {messages.save}
              </button>
              <span role="status" className="text-xs text-muted-foreground">
                {draft !== null && draft !== research.note ? messages.unsaved : saved ? messages.saved : ''}
              </span>
            </div>
          </section>

          <section className="grid gap-2 border-t border-border pt-4">
            <h3 className="text-sm font-semibold">{messages.sources}</h3>
            {availableSites.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {availableSites.map((site) => (
                  <button type="button" key={site.panelId} className={buttonClass} disabled={pending}
                    onClick={() => void update({ action: 'add-source', panelId: site.panelId })}>
                    {messages.add(site.host, site.title)}
                  </button>
                ))}
              </div>
            ) : null}
            {research.sources.length === 0 ? <p className="text-xs text-muted-foreground">{messages.noSources}</p> : (
              <ul className="divide-y divide-border">
                {research.sources.map((source) => (
                  <li key={source.id} className="grid gap-2 py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                    <div className="min-w-0 select-none">
                      <p className="break-words text-sm font-medium">{source.title}</p>
                      <p className="break-all text-xs text-muted-foreground">{source.url}</p>
                    </div>
                    <div className="flex gap-1">
                      <button type="button" className={buttonClass} disabled={pending} aria-label={messages.openSource(source.title)}
                        onClick={() => void openSource(source.id)}>{messages.open}</button>
                      <button type="button" className={buttonClass} disabled={pending} aria-label={messages.removeSource(source.title)}
                        onClick={() => void update({ action: 'remove-source', id: source.id })}>{messages.remove}</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : error ? null : <p role="status" className="text-sm text-muted-foreground">{messages.loading}</p>}
    </Sheet>
  );
}

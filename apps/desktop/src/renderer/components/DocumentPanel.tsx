import type { DocumentPanel as DocumentPanelConfig, Workspace } from '@focuslock/policy-schema';
import { DocumentEditor, documentText, type BlockedInputReason, type DocumentClipboardBridge, type JSONContent } from '@focuslock/tool-document';
import { countWords } from '@focuslock/clipboard';
import { Check, LoaderCircle, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAutosave, type SaveState } from '../hooks/useAutosave';
import { DocumentSubmission } from './DocumentSubmission';
import { words } from '../messages';

const saveLabel: Record<SaveState, string> = {
  idle: '',
  saving: 'Speichert …',
  saved: 'Lokal gespeichert',
  error: 'Speichern fehlgeschlagen',
};

export function DocumentPanel(props: {
  panel: DocumentPanelConfig;
  policy: Workspace['policy'];
  submitted: boolean | null;
  onInputBlocked: (panelId: string, input: BlockedInputReason) => void;
}): React.JSX.Element {
  const { panel, policy, onInputBlocked } = props;
  const [initial, setInitial] = useState<{ content: JSONContent | null } | null>(null);
  const [text, setText] = useState('');
  const [wordCount, setWordCount] = useState(0);
  const autosave = useAutosave();
  const handleInputBlocked = useCallback((input: BlockedInputReason) => onInputBlocked(panel.id, input), [onInputBlocked, panel.id]);

  useEffect(() => {
    let cancelled = false;
    void window.focuslock.loadDocument(panel.id).then(({ content }) => {
      if (cancelled) return;
      setInitial({ content });
      const plainText = documentText(content);
      setText(plainText);
      setWordCount(countWords(plainText));
    });
    return () => {
      cancelled = true;
    };
  }, [panel.id]);

  // Both directions go through the main process; the editor never sees the OS clipboard.
  const bridge = useMemo<DocumentClipboardBridge>(
    () => ({
      copy: (text) => window.focuslock.copyFromEditor(text),
      paste: () => window.focuslock.pasteIntoEditor(),
    }),
    [],
  );

  return (
    <section aria-label={panel.title} data-testid={`panel-${panel.id}`} className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex h-9 shrink-0 items-center justify-between gap-3 border-b border-border px-3">
        <h2 className="truncate text-[12px] font-medium">{panel.title}</h2>
        <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
          <span data-testid="word-count" className="tabular-nums">
            {words(wordCount)}
          </span>
          <span data-testid="save-state" className="flex items-center gap-1" aria-live="polite">
            {autosave.state === 'saving' ? <LoaderCircle className="size-3 animate-spin" strokeWidth={1.75} /> : null}
            {autosave.state === 'saved' ? <Check className="size-3 text-success" strokeWidth={2} /> : null}
            {autosave.state === 'error' ? <TriangleAlert className="size-3 text-danger" strokeWidth={1.75} /> : null}
            {saveLabel[autosave.state]}
          </span>
        </div>
      </header>
      {initial ? (
        <DocumentEditor
          initialContent={initial.content}
          clipboard={bridge}
          allowInternalTransfer={policy.clipboard.editorToEditor.mode !== 'disabled'}
          onExternalInputBlocked={handleInputBlocked}
          ariaLabel={panel.title}
          placeholder="Schreibe hier deine Gedanken in eigenen Worten …"
          onChange={({ json, wordCount: count }) => {
            setWordCount(count);
            if (props.submitted !== null) setText(documentText(json));
            autosave.schedule({ panelId: panel.id, content: json as { type: 'doc' }, wordCount: count });
          }}
        />
      ) : null}
      {props.submitted !== null ? <DocumentSubmission panelId={panel.id} text={text} submitted={props.submitted} /> : null}
    </section>
  );
}

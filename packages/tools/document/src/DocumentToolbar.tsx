import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { Bold, Heading2, Heading3, Italic, List, ListOrdered, Quote, Redo2, Undo2, type LucideIcon } from 'lucide-react';

interface ToolbarState {
  bold: boolean;
  italic: boolean;
  h2: boolean;
  h3: boolean;
  bullet: boolean;
  ordered: boolean;
  quote: boolean;
  canUndo: boolean;
  canRedo: boolean;
}

const EMPTY: ToolbarState = { bold: false, italic: false, h2: false, h3: false, bullet: false, ordered: false, quote: false, canUndo: false, canRedo: false };

function ToolButton(props: { label: string; icon: LucideIcon; active?: boolean; disabled?: boolean; onClick: () => void }): React.JSX.Element {
  const Icon = props.icon;
  return (
    <button
      type="button"
      title={props.label}
      aria-label={props.label}
      aria-pressed={props.active === undefined ? undefined : props.active}
      disabled={props.disabled}
      // Keep the editor selection: a toolbar click must not blur the editor.
      onMouseDown={(event) => event.preventDefault()}
      onClick={props.onClick}
      className="inline-flex size-7 items-center justify-center rounded-control text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-35 aria-pressed:bg-primary-soft aria-pressed:text-primary"
    >
      <Icon className="size-4" strokeWidth={1.75} />
    </button>
  );
}

export function DocumentToolbar({ editor }: { editor: Editor | null }): React.JSX.Element {
  const state =
    useEditorState({
      editor,
      selector: ({ editor: current }): ToolbarState =>
        current
          ? {
              bold: current.isActive('bold'),
              italic: current.isActive('italic'),
              h2: current.isActive('heading', { level: 2 }),
              h3: current.isActive('heading', { level: 3 }),
              bullet: current.isActive('bulletList'),
              ordered: current.isActive('orderedList'),
              quote: current.isActive('blockquote'),
              canUndo: current.can().undo(),
              canRedo: current.can().redo(),
            }
          : EMPTY,
    }) ?? EMPTY;

  const run = (command: (chain: ReturnType<Editor['chain']>) => { run: () => boolean }): void => {
    if (editor) command(editor.chain().focus()).run();
  };

  return (
    <div role="toolbar" aria-label="Textformatierung" className="flex items-center gap-0.5 border-b border-border px-2 py-1">
      <ToolButton label="Fett" icon={Bold} active={state.bold} onClick={() => run((c) => c.toggleBold())} />
      <ToolButton label="Kursiv" icon={Italic} active={state.italic} onClick={() => run((c) => c.toggleItalic())} />
      <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
      <ToolButton label="Überschrift 2" icon={Heading2} active={state.h2} onClick={() => run((c) => c.toggleHeading({ level: 2 }))} />
      <ToolButton label="Überschrift 3" icon={Heading3} active={state.h3} onClick={() => run((c) => c.toggleHeading({ level: 3 }))} />
      <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
      <ToolButton label="Aufzählung" icon={List} active={state.bullet} onClick={() => run((c) => c.toggleBulletList())} />
      <ToolButton label="Nummerierte Liste" icon={ListOrdered} active={state.ordered} onClick={() => run((c) => c.toggleOrderedList())} />
      <ToolButton label="Zitat" icon={Quote} active={state.quote} onClick={() => run((c) => c.toggleBlockquote())} />
      <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
      <ToolButton label="Rückgängig" icon={Undo2} disabled={!state.canUndo} onClick={() => run((c) => c.undo())} />
      <ToolButton label="Wiederholen" icon={Redo2} disabled={!state.canRedo} onClick={() => run((c) => c.redo())} />
    </div>
  );
}

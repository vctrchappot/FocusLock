import type { JSONContent } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import { countWords } from '@focuslock/clipboard';
import { useMemo } from 'react';
import { ControlledClipboard, type DocumentClipboardBridge } from './controlled-clipboard';
import type { BlockedInputReason } from './input-guard';
import { DocumentToolbar } from './DocumentToolbar';

export interface DocumentChange {
  readonly json: JSONContent;
  readonly wordCount: number;
}

export interface DocumentEditorProps {
  initialContent: JSONContent | null;
  clipboard: DocumentClipboardBridge;
  /** Mirrors `policy.clipboard.editorToEditor !== 'disabled'`. Enforcement itself happens in the bridge. */
  allowInternalTransfer: boolean;
  onChange: (change: DocumentChange) => void;
  onExternalInputBlocked?: (input: BlockedInputReason) => void;
  ariaLabel: string;
  placeholder: string;
}

export function DocumentEditor({
  initialContent,
  clipboard,
  allowInternalTransfer,
  onChange,
  onExternalInputBlocked,
  ariaLabel,
  placeholder,
}: DocumentEditorProps): React.JSX.Element {
  const extensions = useMemo(
    () => [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        // Not needed for writing; fewer surfaces (links would create navigable content).
        link: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
      }),
      ControlledClipboard.configure({
        bridge: clipboard,
        allowInternalTransfer,
        onExternalInputBlocked: onExternalInputBlocked ?? (() => undefined),
      }),
    ],
    [clipboard, allowInternalTransfer, onExternalInputBlocked],
  );

  const editor = useEditor({
    extensions,
    content: initialContent ?? undefined,
    editorProps: {
      attributes: {
        class: 'focuslock-prose',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': ariaLabel,
        spellcheck: 'false',
        autocorrect: 'off',
        autocapitalize: 'off',
        'data-testid': 'document-editor',
      },
    },
    onUpdate: ({ editor: current }) => {
      onChange({ json: current.getJSON(), wordCount: countWords(current.getText({ blockSeparator: '\n' })) });
    },
  });

  const isEmpty = useEditorState({ editor, selector: ({ editor: current }) => current.isEmpty });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DocumentToolbar editor={editor} />
      <div className="relative min-h-0 flex-1 overflow-y-auto" onClick={() => editor.commands.focus()}>
        {isEmpty ? (
          <p aria-hidden="true" className="pointer-events-none absolute left-6 top-5 text-[15px] text-muted-foreground/70">
            {placeholder}
          </p>
        ) : null}
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}

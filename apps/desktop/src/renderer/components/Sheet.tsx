import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';

interface SheetProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  testId?: string;
}

/** Modal overlay. While open, the shell suspends native website views so the sheet is never covered. */
export function Sheet({ title, onClose, children, testId }: SheetProps): React.JSX.Element {
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeButton.current?.focus();
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      previous?.focus();
    };
  }, [onClose]);

  return (
    <div className="absolute inset-0 z-20 flex items-start justify-center bg-background/80 px-6 pt-[10vh] backdrop-blur-[2px]" onMouseDown={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid={testId}
        className="flex max-h-[76vh] w-full max-w-xl flex-col overflow-hidden rounded-panel border border-border-strong bg-surface"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="flex items-center justify-between border-b border-border px-5 py-3">
          <h2 className="text-sm font-semibold tracking-tight">{title}</h2>
          <button
            ref={closeButton}
            type="button"
            aria-label="Schliessen"
            onClick={onClose}
            className="inline-flex size-7 items-center justify-center rounded-control text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" strokeWidth={1.75} />
          </button>
        </header>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
      </section>
    </div>
  );
}

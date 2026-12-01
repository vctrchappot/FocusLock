import { FileText, Globe } from 'lucide-react';
import { cn } from '@/lib/cn';
import { originOf, type DraftModel } from '@/lib/builder/model';

/** Schematic picture of what students will see. It shows structure, not the real pages. */
export function LayoutPreview({ model }: { model: DraftModel }) {
  const vertical = model.layout.type === 'vertical-split';
  const split = model.layout.type !== 'single';
  const ratio = model.layout.initialRatio;
  const grow = (index: number): number => (!split ? 1 : index === 0 ? Math.min(0.85, Math.max(0.15, ratio)) : 1 - Math.min(0.85, Math.max(0.15, ratio)));
  return (
    <figure className="m-0">
      <div className={cn('flex aspect-[16/10] gap-1.5 rounded-panel border border-border bg-muted p-1.5', vertical ? 'flex-col' : 'flex-row')} role="img" aria-label="Schematische Vorschau des Layouts">
        {model.panels.map((panel, index) => {
          const Icon = panel.type === 'website' ? Globe : FileText;
          const host = panel.type === 'website' ? originOf(panel.url)?.replace(/^https?:\/\//, '') : undefined;
          return (
            <div key={`${panel.id}-${index}`} style={{ flexGrow: grow(index), flexBasis: 0 }} className="flex min-h-0 min-w-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-control border border-border-strong bg-surface p-2 text-center">
              <Icon className="size-5 text-muted-foreground" aria-hidden />
              <span className="max-w-full truncate text-xs font-medium">{panel.title || 'Ohne Titel'}</span>
              {host ? <span className="max-w-full truncate text-[11px] text-muted-foreground">{host}</span> : null}
            </div>
          );
        })}
      </div>
      <figcaption className="mt-1.5 text-xs text-muted-foreground">Schematische Ansicht{model.layout.resizable && split ? ' · Trennlinie ist verschiebbar' : ''}</figcaption>
    </figure>
  );
}

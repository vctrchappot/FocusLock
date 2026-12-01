import { useRef } from 'react';
import { MAX_RATIO, MIN_RATIO, clampRatio, ratioAfterDrag } from '@focuslock/workspace-engine';

export const DIVIDER_SIZE = 8;
const KEY_STEP = 0.02;

interface DividerProps {
  orientation: 'vertical' | 'horizontal'; // orientation of the *line* (vertical = splits left/right)
  ratio: number;
  onRatioChange: (ratio: number) => void;
  onDragChange: (dragging: boolean) => void;
  containerRef: React.RefObject<HTMLElement | null>;
}

/** Pointer- and keyboard-operable splitter (WAI-ARIA "window splitter"). */
export function Divider({ orientation, ratio, onRatioChange, onDragChange, containerRef }: DividerProps): React.JSX.Element {
  const drag = useRef<{ pointerId: number; start: number; ratio: number; total: number } | null>(null);
  const vertical = orientation === 'vertical';

  const total = (): number => {
    const box = containerRef.current?.getBoundingClientRect();
    return box ? (vertical ? box.width : box.height) : 0;
  };

  const finishDrag = (pointerId: number): void => {
    if (drag.current?.pointerId !== pointerId) return;
    drag.current = null;
    onDragChange(false);
  };

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation={orientation}
      aria-label="Panelgrösse ändern"
      aria-valuemin={Math.round(MIN_RATIO * 100)}
      aria-valuemax={Math.round(MAX_RATIO * 100)}
      aria-valuenow={Math.round(ratio * 100)}
      data-testid="divider"
      className={`group relative shrink-0 touch-none ${vertical ? 'cursor-col-resize' : 'cursor-row-resize'}`}
      style={vertical ? { width: DIVIDER_SIZE } : { height: DIVIDER_SIZE }}
      onPointerDown={(event) => {
        if (event.button !== 0 || drag.current) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { pointerId: event.pointerId, start: vertical ? event.clientX : event.clientY, ratio, total: total() };
        onDragChange(true);
      }}
      onPointerMove={(event) => {
        const state = drag.current;
        if (state?.pointerId !== event.pointerId) return;
        const position = vertical ? event.clientX : event.clientY;
        onRatioChange(ratioAfterDrag(state.ratio, position - state.start, state.total, DIVIDER_SIZE));
      }}
      onPointerUp={(event) => finishDrag(event.pointerId)}
      onPointerCancel={(event) => finishDrag(event.pointerId)}
      onLostPointerCapture={(event) => finishDrag(event.pointerId)}
      onDoubleClick={() => onRatioChange(0.5)}
      onKeyDown={(event) => {
        const step = event.shiftKey ? KEY_STEP * 5 : KEY_STEP;
        const decrease = vertical ? 'ArrowLeft' : 'ArrowUp';
        const increase = vertical ? 'ArrowRight' : 'ArrowDown';
        if (event.key === decrease) onRatioChange(clampRatio(ratio - step));
        else if (event.key === increase) onRatioChange(clampRatio(ratio + step));
        else if (event.key === 'Home') onRatioChange(MIN_RATIO);
        else if (event.key === 'End') onRatioChange(MAX_RATIO);
        else return;
        event.preventDefault();
      }}
    >
      <span
        aria-hidden="true"
        className={`absolute rounded-full bg-transparent transition-colors group-hover:bg-border-strong group-focus-visible:bg-primary group-active:bg-primary ${
          vertical ? 'left-[3px] top-1/2 h-10 w-[2px] -translate-y-1/2' : 'left-1/2 top-[3px] h-[2px] w-10 -translate-x-1/2'
        }`}
      />
    </div>
  );
}

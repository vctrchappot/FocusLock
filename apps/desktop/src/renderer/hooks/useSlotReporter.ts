import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { Rect } from '../../shared/payloads';

/**
 * Native website views are positioned by the main process. This hook measures the placeholder
 * "slots" in the shell and reports their rectangles; it never decides anything security-relevant
 * (main clamps and validates, and site content stays isolated whatever is reported).
 */
export type RegisterSlot = (panelId: string, element: HTMLElement | null) => void;

export function useSlotReporter(suspended: boolean): RegisterSlot {
  const slots = useRef(new Map<string, HTMLElement>());
  const observer = useRef<ResizeObserver | null>(null);
  const frame = useRef<number | null>(null);
  const suspendedRef = useRef(suspended);

  const report = useCallback((): void => {
    frame.current = null;
    const bounds: Record<string, Rect> = {};
    for (const [id, element] of slots.current) {
      const box = element.getBoundingClientRect();
      bounds[id] = {
        x: Math.max(0, Math.round(box.left)),
        y: Math.max(0, Math.round(box.top)),
        width: Math.max(0, Math.round(box.width)),
        height: Math.max(0, Math.round(box.height)),
      };
    }
    window.focuslock.setLayout({ bounds, suspended: suspendedRef.current });
  }, []);

  const schedule = useCallback((): void => {
    if (frame.current === null) frame.current = requestAnimationFrame(report);
  }, [report]);

  useEffect(() => {
    observer.current = new ResizeObserver(schedule);
    for (const element of slots.current.values()) observer.current.observe(element);
    window.addEventListener('resize', schedule);
    return () => {
      observer.current?.disconnect();
      window.removeEventListener('resize', schedule);
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [schedule]);

  // Re-report after every render (layout shifts, divider moves, overlay open/close).
  useLayoutEffect(() => {
    suspendedRef.current = suspended;
    schedule();
  });

  return useCallback<RegisterSlot>(
    (panelId, element) => {
      const previous = slots.current.get(panelId);
      if (previous) observer.current?.unobserve(previous);
      if (element) {
        slots.current.set(panelId, element);
        observer.current?.observe(element);
      } else {
        slots.current.delete(panelId);
      }
      schedule();
    },
    [schedule],
  );
}

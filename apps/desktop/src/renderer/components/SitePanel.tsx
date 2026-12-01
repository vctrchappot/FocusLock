import type { WebsitePanel } from '@focuslock/policy-schema';
import { ArrowLeft, ArrowRight, House, Lock, RotateCw, type LucideIcon } from 'lucide-react';
import { useCallback } from 'react';
import type { SiteState } from '../../shared/ipc';
import type { RegisterSlot } from '../hooks/useSlotReporter';

function NavButton(props: { label: string; icon: LucideIcon; disabled?: boolean; onClick: () => void }): React.JSX.Element {
  const Icon = props.icon;
  return (
    <button
      type="button"
      title={props.label}
      aria-label={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className="inline-flex size-7 items-center justify-center rounded-control text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
    >
      <Icon className="size-4" strokeWidth={1.75} />
    </button>
  );
}

/**
 * Chrome around a website panel. The page itself is a native, isolated view that the main process
 * places over the `slot` element; this component never renders external content.
 */
export function SitePanel(props: {
  panel: WebsitePanel;
  state: SiteState | undefined;
  suspended: boolean;
  registerSlot: RegisterSlot;
}): React.JSX.Element {
  const { panel, state, registerSlot } = props;
  const slotRef = useCallback((element: HTMLElement | null) => registerSlot(panel.id, element), [registerSlot, panel.id]);
  const navigate = (action: 'back' | 'forward' | 'reload' | 'home'): void => {
    void window.focuslock.navigateSite({ panelId: panel.id, action });
  };
  return (
    <section aria-label={panel.title} data-testid={`panel-${panel.id}`} className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex h-9 shrink-0 items-center gap-1 border-b border-border px-1.5">
        <NavButton label="Zurück" icon={ArrowLeft} disabled={!state?.canGoBack} onClick={() => navigate('back')} />
        <NavButton label="Vorwärts" icon={ArrowRight} disabled={!state?.canGoForward} onClick={() => navigate('forward')} />
        <NavButton label="Neu laden" icon={RotateCw} onClick={() => navigate('reload')} />
        <NavButton label="Zur Startseite des Auftrags" icon={House} onClick={() => navigate('home')} />
        <h2 className="ml-1.5 truncate text-[12px] font-medium">{panel.title}</h2>
        {state?.host ? (
          <span className="ml-auto flex min-w-0 items-center gap-1 pr-1.5 text-[11px] text-muted-foreground" data-testid="site-host">
            <Lock className="size-3 shrink-0" strokeWidth={1.75} />
            <span className="truncate">{state.host}</span>
          </span>
        ) : null}
      </header>
      <div ref={slotRef} data-testid={`slot-${panel.id}`} className="relative min-h-0 flex-1 bg-surface">
        {props.suspended ? (
          <p className="absolute inset-0 flex items-center justify-center text-[12px] text-muted-foreground">Quelle pausiert</p>
        ) : null}
      </div>
    </section>
  );
}

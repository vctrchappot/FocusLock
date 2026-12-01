import type { Workspace } from '@focuslock/policy-schema';
import type { BlockedInputReason } from '@focuslock/tool-document';
import { splitExtent } from '@focuslock/workspace-engine';
import { useRef, useState } from 'react';
import type { SiteState } from '../../shared/ipc';
import { useSlotReporter } from '../hooks/useSlotReporter';
import { DIVIDER_SIZE, Divider } from './Divider';
import { DocumentPanel } from './DocumentPanel';
import { SitePanel } from './SitePanel';

interface WorkspaceViewProps {
  workspace: Workspace;
  submittedPanels: readonly string[] | null;
  siteStates: ReadonlyMap<string, SiteState>;
  suspended: boolean;
  onInputBlocked: (panelId: string, input: BlockedInputReason) => void;
}

const PANEL_CLASS = 'flex min-h-0 min-w-0 overflow-hidden rounded-panel border border-border bg-surface';

export function WorkspaceView({ workspace, submittedPanels, siteStates, suspended, onInputBlocked }: WorkspaceViewProps): React.JSX.Element {
  const { layout, panels } = workspace;
  const [ratio, setRatio] = useState(layout.initialRatio);
  const [dragging, setDragging] = useState(false);
  // Native views can intercept pointer events as their frame moves under the divider.
  const siteSuspended = suspended || dragging;
  const registerSlot = useSlotReporter(siteSuspended);
  const container = useRef<HTMLDivElement>(null);
  const horizontal = layout.type !== 'vertical-split';

  const renderPanel = (panel: Workspace['panels'][number]): React.JSX.Element =>
    panel.type === 'website' ? (
      <SitePanel panel={panel} state={siteStates.get(panel.id)} suspended={siteSuspended} registerSlot={registerSlot} />
    ) : (
      <DocumentPanel
        panel={panel}
        policy={workspace.policy}
        submitted={submittedPanels?.includes(panel.id) ?? null}
        onInputBlocked={onInputBlocked}
      />
    );

  const [first, second] = panels;
  // Both panels share the space left by the divider in the configured ratio (see splitExtent).
  const grow = splitExtent(1000, ratio, 0);

  return (
    <div
      ref={container}
      data-testid="workspace"
      className={`flex min-h-0 flex-1 bg-muted p-2 ${horizontal ? 'flex-row' : 'flex-col'}`}
    >
      {first ? (
        <div className={PANEL_CLASS} style={second ? { flexGrow: grow.first, flexBasis: 0 } : { flexGrow: 1 }}>
          {renderPanel(first)}
        </div>
      ) : null}
      {second ? (
        <>
          {layout.resizable ? (
            <Divider orientation={horizontal ? 'vertical' : 'horizontal'} ratio={ratio} onRatioChange={setRatio} onDragChange={setDragging} containerRef={container} />
          ) : (
            <div aria-hidden="true" style={horizontal ? { width: DIVIDER_SIZE } : { height: DIVIDER_SIZE }} />
          )}
          <div className={PANEL_CLASS} style={{ flexGrow: grow.second, flexBasis: 0 }}>
            {renderPanel(second)}
          </div>
        </>
      ) : null}
    </div>
  );
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { BlockedInputReason } from '@focuslock/tool-document';
import type { ClipboardState, ShellState, SiteState } from '../shared/ipc';
import { ActivitySheet } from './components/ActivitySheet';
import { HintsSheet } from './components/HintsSheet';
import { JoinSession } from './components/JoinSession';
import { ErrorState } from './components/ErrorState';
import { ResearchSheet } from './components/ResearchSheet';
import { RulesSheet } from './components/RulesSheet';
import { StatusBar } from './components/StatusBar';
import { TopBar } from './components/TopBar';
import { WorkspaceView } from './components/WorkspaceView';
import { useCountdown } from './hooks/useCountdown';
import { useNotices } from './hooks/useNotices';

type Overlay = 'rules' | 'activity' | 'research' | 'hints' | null;

export function App(): React.JSX.Element | null {
  const [state, setState] = useState<ShellState | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    window.focuslock.getState().then(setState, () => setLoadFailed(true));
  }, []);

  if (loadFailed) {
    return <ErrorState platform="" source="" issues={[{ path: '(shell)', message: 'Der Zustand konnte nicht geladen werden.' }]} />;
  }
  if (!state) return null;
  if (state.status === 'join') return <JoinSession onJoined={setState} />;
  if (state.status === 'error') return <ErrorState platform={state.platform} source={state.source} issues={state.issues} clientConfigInvalid={state.clientConfigInvalid} />;
  return <ReadyApp state={state} />;
}

function ReadyApp({ state }: { state: Extract<ShellState, { status: 'ready' }> }): React.JSX.Element {
  const { workspace } = state;
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [siteStates, setSiteStates] = useState<ReadonlyMap<string, SiteState>>(() => new Map(state.sites.map((site) => [site.panelId, site])));
  const [clipboard, setClipboard] = useState<ClipboardState>(state.clipboard);
  const notices = useNotices();
  const countdown = useCountdown(state.startedAt, workspace.session.durationMinutes);

  useEffect(
    () =>
      window.focuslock.onSiteState((next) => {
        setSiteStates((previous) => new Map(previous).set(next.panelId, next));
      }),
    [],
  );
  useEffect(() => window.focuslock.onClipboardState(setClipboard), []);

  const closeOverlay = useMemo(() => () => setOverlay(null), []);
  const { push: pushNotice } = notices;
  const handlePanelInputBlocked = useCallback(
    (panelId: string, input: BlockedInputReason) => pushNotice({ kind: 'external-input-blocked', panelId, input }),
    [pushNotice],
  );
  const handleResearchInputBlocked = useCallback(
    (input: BlockedInputReason) => pushNotice({ kind: 'external-input-blocked', panelId: null, input }),
    [pushNotice],
  );

  return (
    <div className="relative flex h-full flex-col" data-testid="shell-ready">
      <TopBar
        workspace={workspace}
        platform={state.platform}
        countdown={countdown}
        onShowRules={() => setOverlay('rules')}
        onShowResearch={() => setOverlay('research')}
        onShowHints={state.hasHints ? () => setOverlay('hints') : null}
      />
      <WorkspaceView
        workspace={workspace}
        submittedPanels={state.submittedPanels}
        siteStates={siteStates}
        suspended={overlay !== null}
        onInputBlocked={handlePanelInputBlocked}
      />
      <StatusBar current={notices.current} blockedCount={notices.blockedCount} clipboard={clipboard} onShowActivity={() => setOverlay('activity')} />
      <ResearchSheet open={overlay === 'research'} sites={siteStates} onInputBlocked={handleResearchInputBlocked} onClose={closeOverlay} />
      {overlay === 'hints' ? <HintsSheet onClose={closeOverlay} /> : null}
      {overlay === 'rules' ? <RulesSheet workspace={workspace} configSha256={state.configSha256} onClose={closeOverlay} /> : null}
      {overlay === 'activity' ? <ActivitySheet log={notices.log} onClose={closeOverlay} /> : null}
    </div>
  );
}

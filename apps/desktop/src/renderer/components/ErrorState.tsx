import type { ConfigIssue } from '@focuslock/policy-schema';
import { ShieldX } from 'lucide-react';
import { clientConfigError } from '../messages';

/** Safe error state: shown instead of any panel when the configuration is invalid. Nothing is loaded. */
export function ErrorState(props: { source: string; issues: readonly ConfigIssue[]; platform: string; clientConfigInvalid?: boolean }): React.JSX.Element {
  return (
    <main className="flex h-full flex-col" data-testid="config-error">
      <div className="drag-region h-11 shrink-0 border-b border-border" style={{ paddingLeft: props.platform === 'darwin' ? 84 : 16 }} />
      <div className="flex flex-1 items-center justify-center overflow-y-auto px-6 py-10">
        <div className="w-full max-w-lg">
          <ShieldX className="mb-4 size-6 text-danger" strokeWidth={1.5} />
          <h1 className="text-lg font-semibold tracking-tight">Dieser Auftrag kann nicht gestartet werden</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
            {props.clientConfigInvalid
              ? clientConfigError
              : 'Die Konfiguration ist ungültig oder unvollständig. Aus Sicherheitsgründen wurde nichts geladen und es besteht kein Zugriff auf Webseiten. Wende dich an deine Lehrperson.'}
          </p>
          {props.issues.length ? (
            <ul className="mt-5 space-y-2 rounded-panel border border-border bg-surface p-4">
              {props.issues.slice(0, 20).map((issue, index) => (
                <li key={`${issue.path}-${index}`} className="text-[12px] leading-relaxed">
                  <span className="font-mono text-muted-foreground">{issue.path}</span>
                  <span className="mx-1.5 text-border-strong">·</span>
                  {issue.message}
                </li>
              ))}
            </ul>
          ) : null}
          <p className="mt-4 break-all font-mono text-[11px] text-muted-foreground">{props.source}</p>
        </div>
      </div>
    </main>
  );
}

import type { Workspace } from '@focuslock/policy-schema';
import { describeRules } from '../messages';
import { Sheet } from './Sheet';

export function RulesSheet(props: { workspace: Workspace; configSha256: string; onClose: () => void }): React.JSX.Element {
  const sections = describeRules(props.workspace);
  return (
    <Sheet title="Regeln für diesen Auftrag" onClose={props.onClose} testId="rules-sheet">
      <div className="space-y-5">
        {props.workspace.description ? <p className="text-[13px] leading-relaxed text-muted-foreground">{props.workspace.description}</p> : null}
        {sections.map((section) => (
          <div key={section.title}>
            <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{section.title}</h3>
            <ul className="space-y-1 text-[13px] leading-relaxed">
              {section.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        ))}
        <p className="border-t border-border pt-3 font-mono text-[11px] text-muted-foreground">
          Konfiguration · SHA-256 {props.configSha256.slice(0, 16)}…
        </p>
      </div>
    </Sheet>
  );
}

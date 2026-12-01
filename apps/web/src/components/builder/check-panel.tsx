import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import type { ConfigIssue } from '@focuslock/policy-schema';
import { issueText, warningText } from '@/lib/builder/messages';
import type { Validation } from '@/lib/builder/validate';

export function CheckPanel({ validation }: { validation: Validation }) {
  if (!validation.ok) {
    return (
      <div role="status" aria-live="polite">
        <p className="flex items-center gap-1.5 text-sm font-medium text-danger">
          <AlertTriangle className="size-4" aria-hidden /> Noch nicht veröffentlichbar
        </p>
        <ul className="mt-2 flex flex-col gap-1.5 text-sm">
          {validation.issues.map((issue: ConfigIssue, index) => (
            <li key={`${issue.path}-${index}`} className="text-foreground">
              {issueText(issue)}
            </li>
          ))}
        </ul>
      </div>
    );
  }
  const warnings = validation.warnings.filter((w) => w.severity === 'warning');
  const notes = validation.warnings.filter((w) => w.severity === 'info');
  return (
    <div role="status" aria-live="polite">
      <p className="flex items-center gap-1.5 text-sm font-medium text-success">
        <CheckCircle2 className="size-4" aria-hidden /> Gültig und veröffentlichbar
      </p>
      {warnings.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-2 text-sm">
          {warnings.map((w, index) => (
            <li key={`${w.code}-${w.path}-${index}`} className="flex gap-2 rounded-control bg-warning-soft px-2.5 py-1.5">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
              <span>{warningText(w)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {notes.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-1.5 text-xs text-muted-foreground">
          {[...new Map(notes.map((w) => [w.code, w])).values()].map((w) => (
            <li key={w.code} className="flex gap-2">
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span>{warningText(w)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

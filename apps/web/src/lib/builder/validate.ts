import { loadWorkspace, type WorkspaceWarning } from '@focuslock/workspace-engine';
import type { ConfigIssue } from '@focuslock/policy-schema';

export type Validation =
  | { readonly ok: true; readonly warnings: readonly WorkspaceWarning[] }
  | { readonly ok: false; readonly issues: readonly ConfigIssue[] };

/** Same pipeline as the desktop client uses to load a workspace, so "valid here" means "loads there". */
export function validateConfig(config: unknown): Validation {
  const loaded = loadWorkspace(JSON.stringify(config));
  return loaded.ok ? { ok: true, warnings: loaded.warnings } : { ok: false, issues: loaded.issues };
}

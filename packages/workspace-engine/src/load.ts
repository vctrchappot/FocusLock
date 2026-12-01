import { compilePolicy, evaluateRequest, type CompiledPolicy } from '@focuslock/policy-engine';
import { parseWorkspaceJson, type ConfigIssue, type Workspace } from '@focuslock/policy-schema';
import { lintWorkspace, type WorkspaceWarning } from './lint';

export type LoadedWorkspace =
  | {
      readonly ok: true;
      readonly workspace: Workspace;
      readonly policy: CompiledPolicy;
      readonly warnings: readonly WorkspaceWarning[];
    }
  | { readonly ok: false; readonly issues: readonly ConfigIssue[] };

/**
 * The single entry point for turning configuration text into a runnable workspace.
 * Everything that is not valid, or not internally consistent, yields `ok: false`;
 * callers must then start no panels and no network access (safe error state).
 */
export function loadWorkspace(text: string): LoadedWorkspace {
  const parsed = parseWorkspaceJson(text);
  if (!parsed.ok) return parsed;
  const { workspace } = parsed;

  let policy: CompiledPolicy;
  try {
    policy = compilePolicy(workspace.policy);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unknown error';
    return { ok: false, issues: [{ path: 'policy', message }] };
  }

  // A panel whose own start URL is not navigable under the policy can never work.
  const issues: ConfigIssue[] = [];
  for (const [index, panel] of workspace.panels.entries()) {
    if (panel.type !== 'website') continue;
    const decision = evaluateRequest(policy, { url: panel.url, method: 'GET', resourceType: 'mainFrame' });
    if (!decision.allowed) {
      issues.push({
        path: `panels.${index}.url`,
        message: `The start URL of panel "${panel.id}" is not permitted by policy.network.navigation (${decision.reason}).`,
      });
    }
  }
  if (issues.length > 0) return { ok: false, issues };

  return { ok: true, workspace, policy, warnings: lintWorkspace(workspace) };
}

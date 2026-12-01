import { parseOriginPattern, type NavigationRule, type ResourceRule, type Workspace } from '@focuslock/policy-schema';

export type WarningCode =
  | 'insecure-http-origin'
  | 'wildcard-origin'
  | 'devtools-enabled'
  | 'websocket-allowed'
  | 'subframe-allowed'
  | 'no-session-budget'
  | 'os-clipboard-not-enforceable'
  | 'external-dependencies-may-break';

export interface WorkspaceWarning {
  readonly code: WarningCode;
  readonly severity: 'info' | 'warning';
  /** Config path the warning refers to. */
  readonly path: string;
  /** Human-readable, English. The UI layer maps `code` to localised text. */
  readonly message: string;
}

/**
 * Non-fatal findings for the (future) workspace builder and the client's info view:
 * configurations that are valid but weaker than they look, or not technically enforceable.
 */
export function lintWorkspace(workspace: Workspace): WorkspaceWarning[] {
  const warnings: WorkspaceWarning[] = [];
  const { policy } = workspace;

  const lists: ReadonlyArray<readonly [string, ReadonlyArray<NavigationRule | ResourceRule>]> = [
    ['network.navigation', policy.network.navigation],
    ['network.resources', policy.network.resources],
  ];

  for (const [listName, rules] of lists) {
    for (const [index, rule] of rules.entries()) {
      if (rule.effect !== 'allow') continue;
      const path = `policy.${listName}.${index}`;
      const origin = parseOriginPattern(rule.origin);
      if (!origin) continue;
      if (origin.scheme === 'http') {
        warnings.push({ code: 'insecure-http-origin', severity: 'warning', path, message: `${rule.origin} uses unencrypted HTTP; content can be altered in transit.` });
      }
      if (origin.subdomains) {
        warnings.push({ code: 'wildcard-origin', severity: 'info', path, message: `${rule.origin} allows every subdomain, including user-generated content hosts if any.` });
      }
      const types: readonly string[] = (rule as ResourceRule).resourceTypes ?? [];
      if (types.includes('webSocket')) {
        warnings.push({ code: 'websocket-allowed', severity: 'warning', path, message: 'WebSocket access allows persistent channels to this origin.' });
      }
      if (types.includes('subFrame')) {
        warnings.push({ code: 'subframe-allowed', severity: 'warning', path, message: 'Embedded frames from this origin can host content outside the navigation allow-list.' });
      }
    }
  }

  if (policy.browser.devTools) {
    warnings.push({ code: 'devtools-enabled', severity: 'warning', path: 'policy.browser.devTools', message: 'Developer tools allow inspecting and altering pages and bypassing page-level restrictions.' });
  }

  const budgetRelevant = policy.clipboard.sourceToEditor.mode !== 'disabled' && policy.clipboard.sourceToEditor.mode !== 'unrestricted';
  if (budgetRelevant && !policy.clipboard.sessionBudget) {
    warnings.push({ code: 'no-session-budget', severity: 'info', path: 'policy.clipboard.sessionBudget', message: 'Without a session budget, text can still be transferred word by word without an upper bound.' });
  }

  warnings.push({
    code: 'os-clipboard-not-enforceable',
    severity: 'info',
    path: 'policy.clipboard',
    message: 'Clipboard rules apply inside this client only. Other applications and devices cannot be controlled.',
  });
  warnings.push({
    code: 'external-dependencies-may-break',
    severity: 'info',
    path: 'policy.network.resources',
    message: 'External sites may rely on hosts that are not allow-listed (CDNs, login, analytics). Test each source in the preview.',
  });

  return warnings;
}

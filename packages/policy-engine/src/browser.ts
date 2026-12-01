import type { BrowserPolicy } from '@focuslock/policy-schema';

export type BrowserAction = 'open-window' | 'download' | 'external-protocol' | 'devtools' | 'load-extension';

export interface BrowserDecision {
  readonly allowed: boolean;
  readonly reason: 'allowed-by-policy' | 'denied-by-policy' | 'always-denied';
}

/** Central decision for browser capabilities; enforcement layers must not hard-code their own answers. */
export function evaluateBrowserAction(policy: BrowserPolicy, action: BrowserAction): BrowserDecision {
  switch (action) {
    case 'devtools':
      return policy.devTools
        ? { allowed: true, reason: 'allowed-by-policy' }
        : { allowed: false, reason: 'denied-by-policy' };
    case 'open-window':
    case 'download':
    case 'external-protocol':
    case 'load-extension':
      // Phase 1 supports only the restrictive value (schema: literal(false)).
      return { allowed: false, reason: 'always-denied' };
  }
}

export interface PermissionDecision {
  readonly allowed: boolean;
  readonly reason: 'allowed-by-policy' | 'not-granted';
}

/** Permission requests (camera, microphone, geolocation, notifications, ...) are denied unless listed. */
export function evaluatePermission(policy: BrowserPolicy, permission: string): PermissionDecision {
  const granted = (policy.permissions.allow as readonly string[]).includes(permission);
  return granted ? { allowed: true, reason: 'allowed-by-policy' } : { allowed: false, reason: 'not-granted' };
}

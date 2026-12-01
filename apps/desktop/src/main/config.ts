import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { loadWorkspace, type LoadedWorkspace } from '@focuslock/workspace-engine';
import { MAX_CONFIG_BYTES, type ConfigIssue } from '@focuslock/policy-schema';

export type ConfigLoadResult =
  | { readonly ok: true; readonly loaded: Extract<LoadedWorkspace, { ok: true }>; readonly sha256: string; readonly source: string }
  | { readonly ok: false; readonly issues: readonly ConfigIssue[]; readonly source: string };

/**
 * Reads and validates a workspace file. Any failure (missing file, oversize, invalid JSON,
 * schema or consistency violation) results in `ok: false`: the client then shows a safe error
 * state and never starts a panel.
 *
 * Used by the unmanaged development mode. Managed sessions verify signed bundles separately.
 */
export function loadWorkspaceFile(path: string): ConfigLoadResult {
  const fail = (message: string): ConfigLoadResult => ({ ok: false, source: path, issues: [{ path: '(file)', message }] });

  let text: string;
  try {
    const stats = statSync(path);
    if (!stats.isFile()) return fail('The configuration path is not a regular file.');
    if (stats.size > MAX_CONFIG_BYTES) return fail('Configuration file is too large.');
    text = readFileSync(path, 'utf8');
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return fail(code === 'ENOENT' ? 'Configuration file not found.' : 'Configuration file could not be read.');
  }

  const loaded = loadWorkspace(text);
  if (!loaded.ok) return { ok: false, source: path, issues: loaded.issues };
  return { ok: true, loaded, source: path, sha256: createHash('sha256').update(text).digest('hex') };
}

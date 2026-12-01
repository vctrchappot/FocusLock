import { WorkspaceSchema, type Workspace } from './workspace';

export interface ConfigIssue {
  readonly path: string;
  readonly message: string;
}

export type ParseResult = { readonly ok: true; readonly workspace: Workspace } | { readonly ok: false; readonly issues: readonly ConfigIssue[] };

/** Workspace files are small; anything larger is rejected before parsing. */
export const MAX_CONFIG_BYTES = 1_000_000;

function formatPath(path: readonly PropertyKey[]): string {
  return path.length === 0 ? '(root)' : path.map(String).join('.');
}

/** Validates an already-decoded value. Never throws. */
export function parseWorkspace(input: unknown): ParseResult {
  const result = WorkspaceSchema.safeParse(input);
  if (result.success) return { ok: true, workspace: result.data };
  return {
    ok: false,
    issues: result.error.issues.map((issue) => ({ path: formatPath(issue.path), message: issue.message })),
  };
}

/** Validates raw JSON text. Never throws. */
export function parseWorkspaceJson(text: string): ParseResult {
  if (utf8ByteLength(text) > MAX_CONFIG_BYTES) {
    return { ok: false, issues: [{ path: '(root)', message: 'Configuration file is too large.' }] };
  }
  let decoded: unknown;
  try {
    decoded = JSON.parse(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown error';
    return { ok: false, issues: [{ path: '(root)', message: `Invalid JSON: ${reason}` }] };
  }
  return parseWorkspace(decoded);
}

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

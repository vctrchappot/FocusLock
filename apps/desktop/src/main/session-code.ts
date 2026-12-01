import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { MAX_CONFIG_BYTES, MAX_HINT_DELAY_MINUTES, MAX_HINT_TEXT_LENGTH, MAX_HINT_TITLE_LENGTH, MAX_TIMED_HINTS } from '@focuslock/policy-schema';
import { canonicalize, TrustedKeysSchema, verifyBundle } from '@focuslock/policy-bundle';
import { loadWorkspace } from '@focuslock/workspace-engine';
import { z } from 'zod';
import type { HintsSnapshot, JoinFailure, SubmissionResult } from '../shared/ipc';
import type { ConfigLoadResult } from './config';

const responseSchema = z.strictObject({
  codeId: z.uuid(),
  expiresAt: z.iso.datetime({ offset: true }),
  hasHints: z.boolean().optional(),
  bundle: z.unknown(),
  submittedPanels: z.array(z.string().regex(/^[a-z][a-z0-9-]{0,39}$/)).max(2).optional(),
});
const hintStateSchema = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('locked'),
    afterMinutes: z.number().int().min(0).max(MAX_HINT_DELAY_MINUTES),
  }),
  z.strictObject({
    status: z.literal('available'),
    afterMinutes: z.number().int().min(0).max(MAX_HINT_DELAY_MINUTES),
    title: z.string().min(1).max(MAX_HINT_TITLE_LENGTH),
    text: z.string().min(1).max(MAX_HINT_TEXT_LENGTH),
  }),
]);
const hintsSnapshotSchema = z.strictObject({
  items: z.array(hintStateSchema).max(MAX_TIMED_HINTS),
  nextInMs: z.number().int().min(0).max(MAX_HINT_DELAY_MINUTES * 60_000).nullable(),
});
const serverErrors = z.object({
  message: z.enum(['code_not_found', 'code_revoked', 'code_expired', 'client_limit_reached']),
});

const clientConfigSchema = z.strictObject({
  backend: z.strictObject({ url: z.string(), anonKey: z.string() }),
  trustedKeys: TrustedKeysSchema,
});

export function sessionBackend(env: NodeJS.ProcessEnv, configPath: string | undefined) {
  try {
    const settings = configPath
      ? clientConfigSchema.parse(JSON.parse(readFileSync(configPath, 'utf8')))
      : clientConfigSchema.parse({
        backend: { url: env.FOCUSLOCK_SUPABASE_URL, anonKey: env.FOCUSLOCK_SUPABASE_KEY },
        trustedKeys: JSON.parse(env.FOCUSLOCK_TRUSTED_KEYS ?? '[]') as unknown,
      });
    const url = new URL(settings.backend.url);
    const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) return null;
    if (url.username || url.password) return null;
    const key = settings.backend.anonKey;
    if (!key.startsWith('sb_publishable_')) {
      const payload: unknown = JSON.parse(Buffer.from(key.split('.')[1] ?? '', 'base64url').toString('utf8'));
      if (!z.object({ role: z.literal('anon') }).safeParse(payload).success) return null;
    }
    const keys = settings.trustedKeys;
    if (!keys.length || new Set(keys.map(({ keyId }) => keyId)).size !== keys.length) return null;
    return { url, key, keys };
  } catch {
    return null;
  }
}

type Backend = NonNullable<ReturnType<typeof sessionBackend>>;
type Redemption =
  | { reason: JoinFailure }
  | {
      config: Extract<ConfigLoadResult, { ok: true }>;
      codeId: string;
      hasHints: boolean;
      fetchHints: () => Promise<HintsSnapshot>;
      assignment?: AssignmentSession;
    };

export async function redeemSession(backend: Backend, input: string, clientId: string, request = fetch): Promise<Redemption> {
  const code = input.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!/^[A-HJ-NP-Z2-9]{10}$/.test(code)) return { reason: 'invalid-code' };

  try {
    const response = await callRpc(backend, 'redeem_session_code', { p_code: code, p_client_id: clientId }, request);
    const reader = response.body?.getReader();
    if (!reader) return { reason: 'unavailable' };
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > MAX_CONFIG_BYTES + 4096) {
        await reader.cancel();
        return { reason: 'invalid-policy' };
      }
      chunks.push(chunk.value);
    }
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!response.ok) {
      const error = serverErrors.safeParse(body);
      return { reason: error.success ? error.data.message : 'unavailable' };
    }

    const result = responseSchema.safeParse(body);
    if (!result.success) return { reason: 'invalid-policy' };
    const verified = await verifyBundle(result.data.bundle, backend.keys);
    if (!verified.ok) return { reason: 'invalid-policy' };
    const text = canonicalize(verified.payload.config);
    const loaded = loadWorkspace(text);
    if (!loaded.ok) return { reason: 'invalid-policy' };
    if (Date.parse(result.data.expiresAt) <= Date.now()) return { reason: 'code_expired' };
    return {
      codeId: result.data.codeId,
      hasHints: result.data.hasHints ?? Boolean(loaded.workspace.hints?.length),
      fetchHints: () => fetchSessionHints(backend, code, clientId, request),
      ...(result.data.submittedPanels && {
        assignment: {
          submittedPanels: new Set(result.data.submittedPanels),
          submit: (panelId, studentName, body) => submitDocument(backend, code, clientId, panelId, studentName, body),
        },
      }),
      config: { ok: true, loaded, source: 'session', sha256: createHash('sha256').update(text).digest('hex') },
    };
  } catch {
    return { reason: 'unavailable' };
  }
}


export interface AssignmentSession {
  readonly submittedPanels: Set<string>;
  submit(panelId: string, studentName: string, body: string): Promise<SubmissionResult>;
}

function callRpc(
  backend: Backend,
  name: 'redeem_session_code' | 'submit_document' | 'get_session_hints',
  body: Record<string, string>,
  request = fetch,
): Promise<Response> {
  const headers = new Headers({ apikey: backend.key, 'Content-Type': 'application/json' });
  if (!backend.key.startsWith('sb_publishable_')) headers.set('Authorization', `Bearer ${backend.key}`);
  return request(new URL(`/rest/v1/rpc/${name}`, backend.url), {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });
}

async function fetchSessionHints(backend: Backend, code: string, clientId: string, request = fetch): Promise<HintsSnapshot> {
  const response = await callRpc(backend, 'get_session_hints', { p_code: code, p_client_id: clientId }, request);
  if (!response.ok) throw new Error('Hints unavailable');
  return hintsSnapshotSchema.parse(await response.json());
}

const submissionErrors = z.object({
  message: z.enum(['already_submitted', 'submission_closed', 'invalid_submission']),
});

async function submitDocument(
  backend: Backend,
  code: string,
  clientId: string,
  panelId: string,
  studentName: string,
  body: string,
): Promise<SubmissionResult> {
  try {
    const response = await callRpc(backend, 'submit_document', {
      p_code: code,
      p_client_id: clientId,
      p_panel_id: panelId,
      p_student_name: studentName,
      p_body: body,
    });
    if (response.ok) return 'submitted';
    const error = submissionErrors.safeParse(await response.json());
    return error.success ? error.data.message : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

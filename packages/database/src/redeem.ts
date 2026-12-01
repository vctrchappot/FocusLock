import { z } from 'zod';

/** Error codes raised by `redeem_session_code` (PostgREST message). */
export const REDEEM_ERRORS = ['code_not_found', 'code_revoked', 'code_expired', 'client_limit_reached', 'invalid_client'] as const;
export type RedeemError = (typeof REDEEM_ERRORS)[number];

/** Response of `redeem_session_code`. The bundle itself is verified by `@focuslock/policy-bundle`. */
export const RedeemResponseSchema = z.object({
  codeId: z.uuid(),
  expiresAt: z.string(),
  bundle: z.object({
    payload: z.record(z.string(), z.unknown()),
    signature: z.string(),
    keyId: z.string(),
  }),
});
export type RedeemResponse = z.infer<typeof RedeemResponseSchema>;

export function parseRedeemError(message: string): RedeemError | null {
  return (REDEEM_ERRORS as readonly string[]).includes(message) ? (message as RedeemError) : null;
}

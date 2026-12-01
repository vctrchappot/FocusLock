/**
 * Sender validation for IPC. Pure so it can be unit-tested without Electron.
 *
 * A message is accepted only if all of the following hold:
 *  - it comes from a webContents we created and registered for the required role,
 *  - it was sent by that webContents' top-level frame (never by an embedded frame),
 *  - for the shell: the frame still shows our own bundle (its origin is the registered shell origin).
 */
/**
 * `URL.origin` is the string "null" for custom schemes in Node, so the origin is built from
 * scheme and authority explicitly. Used for both the registered shell origin and incoming frames.
 */
export function originOf(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl);
    return url.host === '' ? null : `${url.protocol}//${url.host}`;
  } catch {
    return null;
  }
}

export type SenderRole = 'shell' | 'site';

export interface SenderInfo {
  readonly webContentsId: number;
  /** `event.senderFrame` exists and has no parent. */
  readonly isTopFrame: boolean;
  readonly frameUrl: string;
}

export interface SenderRegistry {
  readonly shellWebContentsId: number | null;
  readonly shellOrigin: string;
  /** webContents id -> panel id for website panels. */
  readonly sites: ReadonlyMap<number, string>;
}

export type SenderAuthorization =
  | { readonly ok: true; readonly role: 'shell' }
  | { readonly ok: true; readonly role: 'site'; readonly panelId: string }
  | { readonly ok: false };

export function authorizeSender(info: SenderInfo, registry: SenderRegistry, required: SenderRole): SenderAuthorization {
  if (!info.isTopFrame) return { ok: false };

  if (required === 'shell') {
    if (registry.shellWebContentsId === null || info.webContentsId !== registry.shellWebContentsId) return { ok: false };
    const origin = originOf(info.frameUrl);
    return origin !== null && origin === registry.shellOrigin ? { ok: true, role: 'shell' } : { ok: false };
  }

  const panelId = registry.sites.get(info.webContentsId);
  return panelId === undefined ? { ok: false } : { ok: true, role: 'site', panelId };
}

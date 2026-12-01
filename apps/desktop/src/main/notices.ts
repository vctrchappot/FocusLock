import type { Notice, NoticeBody } from '../shared/ipc';

const RESOURCE_THROTTLE_MS = 1000;

/**
 * Collects user-facing notices (blocked requests, clipboard outcomes) and forwards them to the shell.
 * Contains no page content or clipboard text, only codes, hosts and counters.
 */
export class NoticeBus {
  private nextId = 1;
  private readonly lastResource = new Map<string, number>();

  constructor(
    private readonly send: (notice: Notice) => void,
    private readonly now: () => number = Date.now,
  ) {}

  emit(body: NoticeBody): void {
    const at = this.now();
    // A page can fire thousands of blocked subresource requests; keep the shell channel calm.
    if (body.kind === 'resource-blocked') {
      const key = `${body.panelId ?? ''}|${body.host ?? ''}|${body.reason}`;
      const last = this.lastResource.get(key);
      if (last !== undefined && at - last < RESOURCE_THROTTLE_MS) return;
      this.lastResource.set(key, at);
      if (this.lastResource.size > 500) this.lastResource.clear();
    }
    this.send({ ...body, id: this.nextId++, at });
  }
}

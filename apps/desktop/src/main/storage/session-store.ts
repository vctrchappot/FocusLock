import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import type { ClipboardLedger } from '@focuslock/clipboard';
import { MAX_DOCUMENT_JSON_BYTES, ResearchSchema, type Research } from '../../shared/payloads';

export interface SessionRecord {
  readonly startedAt: number;
  readonly ledger: ClipboardLedger;
}

const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

function writeAtomic(path: string, data: string): void {
  const temp = `${path}.${process.pid}.tmp`;
  writeFileSync(temp, data, { encoding: 'utf8', mode: 0o600 });
  renameSync(temp, path);
}

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return undefined;
  }
}

/**
 * Local, per-workspace persistence: the session record (start time, clipboard counters) and one
 * document per editor panel. Writes are synchronous and atomic so that a quit right after an
 * edit cannot lose or truncate a document. Only counters are stored for the clipboard, never text.
 */
export class SessionStore {
  private readonly dir: string;

  constructor(baseDir: string, workspaceId: string, private readonly now: () => number = Date.now) {
    if (!ID.test(workspaceId)) throw new Error('Invalid workspace id.');
    this.dir = resolve(baseDir, workspaceId);
    if (!this.dir.startsWith(resolve(baseDir) + sep)) throw new Error('Workspace directory escapes the base directory.');
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
  }

  reset(): void {
    rmSync(this.dir, { recursive: true, force: true });
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
  }

  loadSession(): SessionRecord {
    const raw = readJson(join(this.dir, 'session.json'));
    if (isSessionRecord(raw)) return raw;
    const fresh: SessionRecord = { startedAt: this.now(), ledger: { wordsTransferred: 0 } };
    this.saveSession(fresh);
    return fresh;
  }

  saveSession(record: SessionRecord): void {
    writeAtomic(join(this.dir, 'session.json'), JSON.stringify(record));
  }

  loadDocument(panelId: string): Record<string, unknown> | null {
    const raw = readJson(this.documentPath(panelId));
    return typeof raw === 'object' && raw !== null && !Array.isArray(raw) && (raw as { type?: unknown }).type === 'doc'
      ? (raw as Record<string, unknown>)
      : null;
  }

  saveDocument(panelId: string, content: Record<string, unknown>): void {
    const serialized = JSON.stringify(content);
    if (serialized.length > MAX_DOCUMENT_JSON_BYTES) throw new Error('Document is too large.');
    writeAtomic(this.documentPath(panelId), serialized);
  }

  loadResearch(): Research {
    const parsed = ResearchSchema.safeParse(readJson(join(this.dir, 'research.json')));
    return parsed.success ? parsed.data : { note: '', sources: [] };
  }

  saveResearch(research: Research): void {
    writeAtomic(join(this.dir, 'research.json'), JSON.stringify(research));
  }

  private documentPath(panelId: string): string {
    if (!ID.test(panelId)) throw new Error('Invalid panel id.');
    return join(this.dir, `document-${panelId}.json`);
  }
}

function isSessionRecord(value: unknown): value is SessionRecord {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as { startedAt?: unknown; ledger?: { wordsTransferred?: unknown } };
  return (
    typeof record.startedAt === 'number' &&
    Number.isFinite(record.startedAt) &&
    typeof record.ledger?.wordsTransferred === 'number' &&
    Number.isInteger(record.ledger.wordsTransferred) &&
    record.ledger.wordsTransferred >= 0
  );
}

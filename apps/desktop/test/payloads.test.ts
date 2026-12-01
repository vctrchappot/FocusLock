import { describe, expect, it } from 'vitest';
import {
  ClipboardCopyPayload,
  DocumentSavePayload,
  DocumentSubmitPayload,
  JoinSessionPayload,
  GetHintsPayload,
  ResearchOpenPayload,
  ResearchUpdatePayload,
  SetLayoutPayload,
  SiteCopyPayload,
  SiteInputBlockedPayload,
  SiteNavigatePayload,
} from '../src/shared/payloads';

describe('IPC payload validation', () => {
  it('accepts only a bounded code string for session joins', () => {
    expect(JoinSessionPayload.safeParse({ code: 'ABCDE-FGHJK' }).success).toBe(true);
    expect(JoinSessionPayload.safeParse({ code: 'A'.repeat(65) }).success).toBe(false);
    expect(JoinSessionPayload.safeParse({ code: 'ABCDE-FGHJK', endpoint: 'https://example.org' }).success).toBe(false);
  });

  it('accepts only a document panel ID, name and non-empty text for submissions', () => {
    const submission = { panelId: 'document', studentName: 'Lin', text: 'Endfassung' };
    expect(DocumentSubmitPayload.safeParse(submission).success).toBe(true);
    expect(DocumentSubmitPayload.safeParse({ ...submission, text: '   ' }).success).toBe(false);
    expect(DocumentSubmitPayload.safeParse({ ...submission, panelId: '../research' }).success).toBe(false);
    expect(DocumentSubmitPayload.safeParse({ ...submission, code: 'ABCDE23456' }).success).toBe(false);
    expect(DocumentSubmitPayload.safeParse({ ...submission, sourceIds: ['https://example.org'] }).success).toBe(false);
    expect(DocumentSubmitPayload.safeParse({ ...submission, sourceIds: ['21ac5a37-ae57-4344-8d12-047b29486f38'] }).success).toBe(true);
  });

  it('accepts only panel IDs and saved source IDs for research navigation', () => {
    const id = '21ac5a37-ae57-4344-8d12-047b29486f38';
    expect(ResearchUpdatePayload.safeParse({ action: 'add-source', panelId: 'research' }).success).toBe(true);
    expect(ResearchUpdatePayload.safeParse({ action: 'add-source', panelId: 'research', url: 'https://example.org' }).success).toBe(false);
    expect(ResearchUpdatePayload.safeParse({ action: 'save-note', note: 'x'.repeat(10_001) }).success).toBe(false);
    expect(ResearchOpenPayload.safeParse({ id }).success).toBe(true);
    expect(ResearchOpenPayload.safeParse({ id, url: 'https://example.org' }).success).toBe(false);
  });

  it('accepts no caller-provided clock or options for hint queries', () => {
    expect(GetHintsPayload.safeParse(undefined).success).toBe(true);
    expect(GetHintsPayload.safeParse({ now: Number.MAX_SAFE_INTEGER }).success).toBe(false);
  });

  it('accepts well-formed layout payloads', () => {
    expect(SetLayoutPayload.safeParse({ bounds: { research: { x: 0, y: 10, width: 400, height: 300 } }, suspended: false }).success).toBe(true);
  });

  it.each([
    ['negative coordinates', { bounds: { research: { x: -1, y: 0, width: 1, height: 1 } }, suspended: false }],
    ['fractional values', { bounds: { research: { x: 0.5, y: 0, width: 1, height: 1 } }, suspended: false }],
    ['huge values', { bounds: { research: { x: 0, y: 0, width: 1e9, height: 1 } }, suspended: false }],
    ['NaN', { bounds: { research: { x: Number.NaN, y: 0, width: 1, height: 1 } }, suspended: false }],
    ['bad panel id', { bounds: { '../x': { x: 0, y: 0, width: 1, height: 1 } }, suspended: false }],
    ['extra keys', { bounds: {}, suspended: false, extra: 1 }],
    ['missing suspended', { bounds: {} }],
    ['not an object', 'x'],
  ])('rejects layout payload with %s', (_label, payload) => {
    expect(SetLayoutPayload.safeParse(payload).success).toBe(false);
  });

  it('validates navigation requests', () => {
    expect(SiteNavigatePayload.safeParse({ panelId: 'research', action: 'back' }).success).toBe(true);
    expect(SiteNavigatePayload.safeParse({ panelId: 'research', action: 'goto' }).success).toBe(false);
    expect(SiteNavigatePayload.safeParse({ panelId: 'research', action: 'back', url: 'https://evil.test' }).success).toBe(false);
  });

  it('bounds the size of clipboard text', () => {
    expect(ClipboardCopyPayload.safeParse({ text: 'a'.repeat(1_100_000) }).success).toBe(true);
    expect(ClipboardCopyPayload.safeParse({ text: 'a'.repeat(1_100_001) }).success).toBe(false);
    expect(SiteCopyPayload.safeParse({ text: 5 }).success).toBe(false);
    expect(SiteCopyPayload.safeParse({}).success).toBe(false);
  });

  it('only accepts known blocked-input kinds', () => {
    expect(SiteInputBlockedPayload.safeParse({ input: 'paste' }).success).toBe(true);
    expect(SiteInputBlockedPayload.safeParse({ input: 'keylog' }).success).toBe(false);
  });

  it('requires documents to be Tiptap docs and counts to be sane', () => {
    expect(DocumentSavePayload.safeParse({ panelId: 'document', content: { type: 'doc', content: [] }, wordCount: 0 }).success).toBe(true);
    expect(DocumentSavePayload.safeParse({ panelId: 'document', content: { type: 'html' }, wordCount: 0 }).success).toBe(false);
    expect(DocumentSavePayload.safeParse({ panelId: 'document', content: { type: 'doc' }, wordCount: -1 }).success).toBe(false);
    expect(DocumentSavePayload.safeParse({ panelId: '../../etc', content: { type: 'doc' }, wordCount: 0 }).success).toBe(false);
  });
});

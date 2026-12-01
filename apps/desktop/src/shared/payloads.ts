/** Zod schemas for every payload the main process receives. Validated at the trust boundary. */
import { z } from 'zod';

const panelId = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/);
const MAX_TEXT = 1_100_000;
export const MAX_DOCUMENT_JSON_BYTES = 5_000_000;

const rect = z.strictObject({
  x: z.number().int().min(0).max(20_000),
  y: z.number().int().min(0).max(20_000),
  width: z.number().int().min(0).max(20_000),
  height: z.number().int().min(0).max(20_000),
});
export type Rect = z.infer<typeof rect>;

export const SetLayoutPayload = z.strictObject({
  /** Slot rectangles of website panels in window content coordinates (CSS px == DIP at zoom 1). */
  bounds: z.record(panelId, rect),
  /** True while a shell overlay (sheet/dialog) is open: native site views must not cover it. */
  suspended: z.boolean(),
});
export type SetLayoutPayload = z.infer<typeof SetLayoutPayload>;

export const SiteNavigatePayload = z.strictObject({
  panelId,
  action: z.enum(['back', 'forward', 'reload', 'home']),
});
export type SiteNavigatePayload = z.infer<typeof SiteNavigatePayload>;

export const ClipboardCopyPayload = z.strictObject({ text: z.string().max(MAX_TEXT) });
export const DocumentLoadPayload = z.strictObject({ panelId });
export const DocumentSavePayload = z.strictObject({
  panelId,
  content: z.looseObject({ type: z.literal('doc') }),
  wordCount: z.number().int().min(0).max(10_000_000),
});
export type DocumentSavePayload = z.infer<typeof DocumentSavePayload>;

export const SiteCopyPayload = z.strictObject({ text: z.string().max(MAX_TEXT) });
export const SiteInputBlockedPayload = z.strictObject({ input: z.enum(['paste', 'drop', 'drag']) });


export const GetHintsPayload = z.undefined();

export const JoinSessionPayload = z.strictObject({ code: z.string().max(64) });


export const MAX_RESEARCH_NOTE_LENGTH = 10_000;
export const MAX_RESEARCH_SOURCES = 50;
export const MAX_SOURCE_URL_LENGTH = 2048;
export const MAX_SOURCE_TITLE_LENGTH = 240;

const sourceId = z.uuid();
export const MAX_SUBMISSION_BYTES = 1_000_000;

export const DocumentSubmitPayload = z.strictObject({
  panelId,
  studentName: z.string().trim().min(1).max(120),
  text: z.string().max(MAX_SUBMISSION_BYTES).refine((text) => text.trim().length > 0 && !text.includes('\0')),
  sourceIds: z.array(sourceId).max(MAX_RESEARCH_SOURCES).optional(),
});
export type DocumentSubmitPayload = z.infer<typeof DocumentSubmitPayload>;

const researchNote = z.string().max(MAX_RESEARCH_NOTE_LENGTH);
const researchSource = z.strictObject({
  id: sourceId,
  panelId,
  url: z.url({ protocol: /^https?$/ }).max(MAX_SOURCE_URL_LENGTH),
  title: z.string().min(1).max(MAX_SOURCE_TITLE_LENGTH),
});

export const ResearchSchema = z.strictObject({
  note: researchNote,
  sources: z.array(researchSource).max(MAX_RESEARCH_SOURCES),
});
export type Research = z.infer<typeof ResearchSchema>;

export const ResearchUpdatePayload = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('save-note'), note: researchNote }),
  z.strictObject({ action: z.literal('add-source'), panelId }),
  z.strictObject({ action: z.literal('remove-source'), id: sourceId }),
]);
export type ResearchUpdatePayload = z.infer<typeof ResearchUpdatePayload>;

export const ResearchOpenPayload = z.strictObject({ id: sourceId });

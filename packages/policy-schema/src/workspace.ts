import { z } from 'zod';
import { PolicySchema } from './policy';

const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/, 'Use lowercase letters, digits and "-" (max. 64 characters).');
const panelId = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/, 'Panel ids start with a letter; lowercase letters, digits and "-".');

export const LayoutSchema = z.strictObject({
  type: z.enum(['single', 'horizontal-split', 'vertical-split']),
  resizable: z.boolean().default(true),
  /** Share of the first panel in a split, 0.15–0.85. */
  initialRatio: z.number().min(0.15).max(0.85).default(0.5),
});

const websiteUrl = z.url({ protocol: /^https?$/, hostname: z.regexes.hostname }).max(2048);

export const PanelSchema = z.discriminatedUnion('type', [
  z.strictObject({ id: panelId, type: z.literal('website'), title: z.string().min(1).max(80), url: websiteUrl }),
  z.strictObject({ id: panelId, type: z.literal('document'), title: z.string().min(1).max(80) }),
]);

export const MAX_TIMED_HINTS = 12;
export const MAX_HINT_DELAY_MINUTES = 1440;
export const MAX_HINT_TITLE_LENGTH = 80;
export const MAX_HINT_TEXT_LENGTH = 2000;

export const TimedHintSchema = z.strictObject({
  afterMinutes: z.number().int().min(0).max(MAX_HINT_DELAY_MINUTES),
  title: z.string().trim().min(1).max(MAX_HINT_TITLE_LENGTH),
  text: z.string().trim().min(1).max(MAX_HINT_TEXT_LENGTH),
});
export type TimedHint = z.infer<typeof TimedHintSchema>;

export const SessionSchema = z.strictObject({
  /** Descriptive label in Phase 1; behaviour is defined by `policy`. `restricted` and `exam` need OS-level support (Phase 4). */
  mode: z.enum(['guided', 'focused']).default('focused'),
  durationMinutes: z.number().int().min(1).max(1440).optional(),
});

export const PersistenceSchema = z.strictObject({
  documents: z.literal('local').default('local'),
});

export const WorkspaceSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    id: slug,
    name: z.string().min(1).max(120),
    description: z.string().max(2000).optional(),
    hints: z.array(TimedHintSchema).max(MAX_TIMED_HINTS).optional(),
    layout: LayoutSchema,
    panels: z.array(PanelSchema).min(1).max(2),
    policy: PolicySchema,
    session: SessionSchema.prefault({}),
    persistence: PersistenceSchema.prefault({}),
  })
  .superRefine((workspace, ctx) => {
    const expected = workspace.layout.type === 'single' ? 1 : 2;
    if (workspace.panels.length !== expected) {
      ctx.addIssue({
        code: 'custom',
        path: ['panels'],
        message: `Layout "${workspace.layout.type}" requires exactly ${expected} panel(s), got ${workspace.panels.length}.`,
      });
    }
    const seen = new Set<string>();
    for (const [index, panel] of workspace.panels.entries()) {
      if (seen.has(panel.id)) {
        ctx.addIssue({ code: 'custom', path: ['panels', index, 'id'], message: `Duplicate panel id "${panel.id}".` });
      }
      seen.add(panel.id);
    }
  });

export type Layout = z.infer<typeof LayoutSchema>;
export type Panel = z.infer<typeof PanelSchema>;
export type WebsitePanel = Extract<Panel, { type: 'website' }>;
export type DocumentPanel = Extract<Panel, { type: 'document' }>;
export type Workspace = z.infer<typeof WorkspaceSchema>;
export type WorkspaceInput = z.input<typeof WorkspaceSchema>;

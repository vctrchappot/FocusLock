import { z } from 'zod';
import { parseOriginPattern, parsePathPattern } from './patterns';

/** Electron's `details.resourceType` vocabulary. */
export const RESOURCE_TYPES = [
  'mainFrame',
  'subFrame',
  'stylesheet',
  'script',
  'image',
  'font',
  'object',
  'xhr',
  'ping',
  'cspReport',
  'media',
  'webSocket',
  'other',
] as const;
export type ResourceType = (typeof RESOURCE_TYPES)[number];

/** Resource types a resource rule covers when `resourceTypes` is omitted. Risky ones must be opted into. */
export const DEFAULT_RESOURCE_TYPES: readonly ResourceType[] = [
  'image',
  'stylesheet',
  'font',
  'media',
  'script',
  'xhr',
  'other',
];

export const HTTP_METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

export const DEFAULT_NAVIGATION_METHODS: readonly HttpMethod[] = ['GET', 'HEAD'];
export const DEFAULT_RESOURCE_METHODS: readonly HttpMethod[] = ['GET', 'HEAD', 'OPTIONS'];

const originPattern = z.string().refine((value) => parseOriginPattern(value) !== null, {
  error: 'Expected "http(s)://host[:port]" or "http(s)://*.host" without path, credentials or trailing dot.',
});

const pathPattern = z.string().refine((value) => parsePathPattern(value) !== null, {
  error: 'Expected an absolute path using exact segments, "*" (one segment) or a trailing "**".',
});

const ruleId = z
  .string()
  .regex(/^[a-z0-9][a-z0-9._-]{0,63}$/, 'Rule ids use lowercase letters, digits, ".", "_" and "-".');

const queryRule = z.record(z.string().min(1), z.union([z.string(), z.array(z.string()).min(1)]));

const baseRule = {
  id: ruleId.optional(),
  /** `deny` always beats `allow` (deny-overrides), independent of rule order. */
  effect: z.enum(['allow', 'deny']).default('allow'),
  origin: originPattern,
  /** Omitted: every path of the origin. Otherwise any of the listed patterns. */
  paths: z.array(pathPattern).min(1).optional(),
  /**
   * Omitted: any query string. Present: every query parameter of the URL must be listed here
   * with an exact value, a list of exact values, or "*".
   */
  query: queryRule.optional(),
  methods: z.array(z.enum(HTTP_METHODS)).min(1).optional(),
};

export const NavigationRuleSchema = z.strictObject(baseRule);
export const ResourceRuleSchema = z.strictObject({
  ...baseRule,
  resourceTypes: z.array(z.enum(RESOURCE_TYPES)).min(1).optional(),
});

export const NetworkPolicySchema = z.strictObject({
  /** Top-level navigations (`mainFrame`). Being navigable does not make a host usable as a resource. */
  navigation: z.array(NavigationRuleSchema).default([]),
  /** Everything a page loads (images, scripts, fetches, optionally frames and WebSockets). */
  resources: z.array(ResourceRuleSchema).default([]),
  /** Every redirect hop is evaluated again. Cannot be disabled. */
  validateRedirects: z.literal(true).default(true),
  /** Phase 1 enforces only the restrictive value for the following switches. */
  popups: z.literal(false).default(false),
  downloads: z.literal(false).default(false),
  uploads: z.literal(false).default(false),
});

export const TransferRuleSchema = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('disabled') }),
  z.strictObject({ mode: z.literal('unrestricted') }),
  z.strictObject({ mode: z.literal('word-limit'), maxWords: z.number().int().min(1).max(10_000) }),
  z.strictObject({ mode: z.literal('character-limit'), maxCharacters: z.number().int().min(1).max(100_000) }),
]);
export type TransferRule = z.infer<typeof TransferRuleSchema>;

export const ClipboardPolicySchema = z.strictObject({
  /** Selecting text in a website panel and pasting it into an editor panel. */
  sourceToEditor: TransferRuleSchema.default({ mode: 'disabled' }),
  /** Copying/cutting inside an editor and pasting it into an editor. */
  editorToEditor: TransferRuleSchema.default({ mode: 'unrestricted' }),
  /** Cumulative cap over all source-to-editor transfers of a session. */
  sessionBudget: z.strictObject({ words: z.number().int().min(1).max(1_000_000) }).optional(),
  /** The operating-system clipboard is never read by the workspace. Cannot be enabled in Phase 1. */
  allowExternalClipboard: z.literal(false).default(false),
  allowImages: z.literal(false).default(false),
});

export const PERMITTED_PERMISSIONS = ['fullscreen', 'pointerLock'] as const;

export const BrowserPolicySchema = z.strictObject({
  devTools: z.boolean().default(false),
  /** Extensions are never loaded in Phase 1. */
  extensions: z.literal(false).default(false),
  externalProtocols: z.literal(false).default(false),
  /** Everything not listed is denied. Camera, microphone, geolocation, notifications, screen sharing: not enableable in Phase 1. */
  permissions: z
    .strictObject({ allow: z.array(z.enum(PERMITTED_PERMISSIONS)).default([]) })
    .prefault({}),
});

export const PolicySchema = z.strictObject({
  defaultAction: z.literal('deny'),
  network: NetworkPolicySchema.prefault({}),
  clipboard: ClipboardPolicySchema.prefault({}),
  browser: BrowserPolicySchema.prefault({}),
});

export type NavigationRule = z.infer<typeof NavigationRuleSchema>;
export type ResourceRule = z.infer<typeof ResourceRuleSchema>;
export type NetworkPolicy = z.infer<typeof NetworkPolicySchema>;
export type ClipboardPolicy = z.infer<typeof ClipboardPolicySchema>;
export type BrowserPolicy = z.infer<typeof BrowserPolicySchema>;
export type Policy = z.infer<typeof PolicySchema>;

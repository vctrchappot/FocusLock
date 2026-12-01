import {
  DEFAULT_NAVIGATION_METHODS,
  DEFAULT_RESOURCE_METHODS,
  DEFAULT_RESOURCE_TYPES,
  HTTP_METHODS,
  RESOURCE_TYPES,
  parseOriginPattern,
  parsePathPattern,
  type BrowserPolicy,
  type HttpMethod,
  type NavigationRule,
  type OriginPattern,
  type PathPattern,
  type Policy,
  type ResourceRule,
  type ResourceType,
} from '@focuslock/policy-schema';

export interface CompiledRule {
  readonly id: string | undefined;
  readonly effect: 'allow' | 'deny';
  readonly origin: OriginPattern;
  readonly paths: readonly PathPattern[] | undefined;
  readonly query: ReadonlyMap<string, readonly string[]> | undefined;
  readonly methods: ReadonlySet<HttpMethod>;
  readonly resourceTypes: ReadonlySet<ResourceType>;
}

export interface CompiledPolicy {
  readonly navigation: readonly CompiledRule[];
  readonly resources: readonly CompiledRule[];
  readonly browser: BrowserPolicy;
  readonly blockUploads: boolean;
}

function compileRule(
  rule: NavigationRule | ResourceRule,
  fallbackMethods: readonly HttpMethod[],
  fallbackTypes: readonly ResourceType[],
  index: number,
  list: string,
): CompiledRule {
  const origin = parseOriginPattern(rule.origin);
  if (!origin) throw new Error(`${list}[${index}]: invalid origin pattern "${rule.origin}"`);

  const paths = rule.paths?.map((raw) => {
    const parsed = parsePathPattern(raw);
    if (!parsed) throw new Error(`${list}[${index}]: invalid path pattern "${raw}"`);
    return parsed;
  });

  const query = rule.query
    ? new Map(Object.entries(rule.query).map(([key, value]) => [key, typeof value === 'string' ? [value] : value]))
    : undefined;

  // Defaults are deliberately asymmetric: an *allow* rule opens only the conservative defaults,
  // a *deny* rule closes everything unless narrowed, so a deny can never be bypassed by an
  // unusual method or resource type that merely fell outside the allow defaults.
  const isDeny = rule.effect === 'deny';
  const methods = rule.methods ?? (isDeny ? HTTP_METHODS : fallbackMethods);
  const resourceTypes = ('resourceTypes' in rule ? rule.resourceTypes : undefined) ?? (isDeny ? RESOURCE_TYPES : fallbackTypes);

  return {
    id: rule.id,
    effect: rule.effect,
    origin,
    paths,
    query,
    methods: new Set(methods),
    resourceTypes: new Set(resourceTypes),
  };
}

/**
 * Compiles a schema-validated policy into its evaluation form.
 * Throws if the policy was not produced by the schema (patterns are re-parsed with the same parsers).
 */
export function compilePolicy(policy: Policy): CompiledPolicy {
  return {
    navigation: policy.network.navigation.map((rule, index) =>
      compileRule(rule, DEFAULT_NAVIGATION_METHODS, ['mainFrame'], index, 'network.navigation'),
    ),
    resources: policy.network.resources.map((rule, index) =>
      compileRule(rule, DEFAULT_RESOURCE_METHODS, DEFAULT_RESOURCE_TYPES, index, 'network.resources'),
    ),
    browser: policy.browser,
    blockUploads: !policy.network.uploads,
  };
}

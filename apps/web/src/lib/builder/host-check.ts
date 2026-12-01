import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { evaluatePageDependencies, type OriginDependency } from '@focuslock/workspace-engine';
import type { Policy } from '@focuslock/policy-schema';

const MAX_REDIRECTS = 5;
const MAX_HTML_BYTES = 512 * 1024;
const FETCH_TIMEOUT_MS = 8_000;

export interface PanelHostCheckResult {
  readonly panelId: string;
  readonly panelTitle: string;
  readonly startUrl: string;
  readonly ok: boolean;
  readonly status?: number | undefined;
  readonly finalUrl?: string | undefined;
  readonly contentType?: string | undefined;
  readonly nonHtml?: boolean | undefined;
  readonly dependencies: readonly OriginDependency[];
  readonly error?: string | undefined;
}

export interface HostCheckDeps {
  readonly lookup?: (hostname: string) => Promise<readonly { address: string }[]>;
  readonly fetch?: typeof globalThis.fetch;
  readonly allowLoopback?: boolean;
}

function isBlockedIpv4(octets: readonly [number, number, number, number], allowLoopback: boolean): boolean {
  const [a, b, c] = octets;
  if (a === 127) return !allowLoopback; // loopback 127.0.0.0/8
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // RFC 1918
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return true; // link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC 1918
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // IETF / TEST-NET-1
  if (a === 192 && b === 168) return true; // RFC 1918
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast + reserved + broadcast
  return false;
}

function expandIpv6(raw: string): number[] | null {
  const withoutZone = raw.split('%')[0]?.toLowerCase() ?? '';
  let input = withoutZone;

  // Convert trailing IPv4 dotted-quad (e.g. ::ffff:127.0.0.1) into two hextets.
  const lastColon = input.lastIndexOf(':');
  if (lastColon !== -1 && input.slice(lastColon + 1).includes('.')) {
    const v4 = input.slice(lastColon + 1).split('.').map(Number);
    const [a, b, c, d] = v4;
    if (
      v4.length !== 4 ||
      a === undefined ||
      b === undefined ||
      c === undefined ||
      d === undefined ||
      v4.some((n) => !Number.isInteger(n) || n < 0 || n > 255)
    ) {
      return null;
    }
    const hi = ((a << 8) | b).toString(16);
    const lo = ((c << 8) | d).toString(16);
    input = `${input.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const halves = input.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves[1] ? halves[1].split(':') : [];
  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 && missing !== 0) return null;
  if (halves.length === 2 && missing < 1) return null;

  const groups = [...left, ...Array.from({ length: Math.max(0, missing) }, () => '0'), ...right];
  if (groups.length !== 8) return null;
  const hextets: number[] = [];
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
    hextets.push(parseInt(group, 16));
  }
  return hextets;
}

export function isPrivateOrReservedIp(rawIp: string, options: { allowLoopback?: boolean } = {}): boolean {
  const allowLoopback = options.allowLoopback === true;
  const ip = rawIp.startsWith('[') && rawIp.endsWith(']') ? rawIp.slice(1, -1) : rawIp;
  const family = isIP(ip);
  if (family === 4) {
    const parts = ip.split('.').map(Number);
    const [a, b, c, d] = parts;
    if (
      parts.length !== 4 ||
      a === undefined ||
      b === undefined ||
      c === undefined ||
      d === undefined ||
      parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)
    ) {
      return true;
    }
    return isBlockedIpv4([a, b, c, d], allowLoopback);
  }
  if (family === 6) {
    const h = expandIpv6(ip);
    if (!h) return true;
    const [h0, h1, h2, h3, h4, h5, h6, h7] = h;
    if (
      h0 === undefined ||
      h1 === undefined ||
      h2 === undefined ||
      h3 === undefined ||
      h4 === undefined ||
      h5 === undefined ||
      h6 === undefined ||
      h7 === undefined
    ) {
      return true;
    }
    const allZeroPrefix = h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0;
    if (allZeroPrefix && h5 === 0 && h6 === 0 && h7 === 0) return true; // ::
    if (allZeroPrefix && h5 === 0 && h6 === 0 && h7 === 1) return !allowLoopback; // ::1
    if (allZeroPrefix && (h5 === 0xffff || h5 === 0)) {
      const octets: [number, number, number, number] = [
        (h6 >> 8) & 0xff,
        h6 & 0xff,
        (h7 >> 8) & 0xff,
        h7 & 0xff,
      ];
      return isBlockedIpv4(octets, allowLoopback);
    }
    if (h0 === 0x0064 && h1 === 0xff9b && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0) return true; // NAT64
    if ((h0 & 0xfe00) === 0xfc00) return true; // ULA fc00::/7
    if ((h0 & 0xffc0) === 0xfe80) return true; // link-local fe80::/10
    if ((h0 & 0xffc0) === 0xfec0) return true; // site-local fec0::/10
    if ((h0 & 0xff00) === 0xff00) return true; // multicast ff00::/8
    if (h0 === 0x2001 && h1 === 0x0db8) return true; // documentation 2001:db8::/32
    return false;
  }
  return true;
}

async function assertSafeFetchTarget(rawUrl: string, deps: HostCheckDeps): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('Ungültige Start-Adresse.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('Es werden nur http(s)-Adressen geprüft.');
  }
  if (url.username || url.password) {
    throw new Error('Adressen mit Zugangsdaten werden nicht geprüft.');
  }

  const allowLoopback = deps.allowLoopback === true;
  const host = url.hostname.toLowerCase();
  const bareHost = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;

  if (bareHost === 'localhost' || bareHost.endsWith('.localhost')) {
    if (!allowLoopback) throw new Error('Lokale und interne Netzwerkadressen werden nicht geprüft.');
  }
  if (bareHost.endsWith('.local') || bareHost.endsWith('.internal') || bareHost.endsWith('.home.arpa')) {
    throw new Error('Lokale und interne Netzwerkadressen werden nicht geprüft.');
  }

  if (isIP(bareHost) !== 0) {
    if (isPrivateOrReservedIp(bareHost, { allowLoopback })) {
      throw new Error('Lokale und interne Netzwerkadressen werden nicht geprüft.');
    }
    return url;
  }

  const lookup = deps.lookup ?? ((hostname: string) => dnsLookup(hostname, { all: true, order: 'verbatim' }));
  let records: readonly { address: string }[];
  try {
    records = await lookup(bareHost);
  } catch {
    throw new Error(`Der Hostname „${bareHost}“ konnte nicht aufgelöst werden.`);
  }
  if (records.length === 0) {
    throw new Error(`Der Hostname „${bareHost}“ konnte nicht aufgelöst werden.`);
  }
  for (const record of records) {
    if (isPrivateOrReservedIp(record.address, { allowLoopback })) {
      throw new Error('Lokale und interne Netzwerkadressen werden nicht geprüft.');
    }
  }
  return url;
}

async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      const remaining = maxBytes - total;
      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        total += remaining;
        await reader.cancel().catch(() => undefined);
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

/**
 * Probes one website panel start URL safely from the server, following redirects manually with
 * SSRF validation on every hop, and evaluates all discovered subresource hosts against `policy`.
 */
export async function probePanelDependencies(
  panel: { readonly id: string; readonly title: string; readonly url: string },
  policy: Policy,
  deps: HostCheckDeps = {},
): Promise<PanelHostCheckResult> {
  const fetchImpl = deps.fetch ?? globalThis.fetch;
  const effectiveDeps: HostCheckDeps = {
    ...deps,
    allowLoopback: deps.allowLoopback ?? process.env.FOCUSLOCK_ALLOW_LOCAL_HOST_CHECK === '1',
  };

  try {
    let currentUrl = (await assertSafeFetchTarget(panel.url, effectiveDeps)).href;
    const redirectHops: string[] = [];
    let response: Response | null = null;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      response = await fetchImpl(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        cache: 'no-store',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          'user-agent': 'FocusLock-HostChecker/1.0',
          accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        await response.body?.cancel().catch(() => undefined);
        if (!location) break;
        if (hop === MAX_REDIRECTS) {
          throw new Error('Zu viele Weiterleitungen beim Abruf der Start-Adresse.');
        }
        const nextUrl = new URL(location, currentUrl).href;
        await assertSafeFetchTarget(nextUrl, effectiveDeps);
        redirectHops.push(nextUrl);
        currentUrl = nextUrl;
        continue;
      }
      break;
    }

    if (!response) throw new Error('Keine Antwort vom Zielserver erhalten.');

    const contentType = response.headers.get('content-type') ?? '';
    const isHtml = contentType === '' || /(?:text\/html|application\/xhtml\+xml)/i.test(contentType);
    const html = isHtml ? await readBoundedText(response, MAX_HTML_BYTES) : '';
    if (!isHtml) await response.body?.cancel().catch(() => undefined);

    const report = evaluatePageDependencies(policy, {
      startUrl: panel.url,
      finalUrl: currentUrl,
      redirectHops,
      html,
    });

    return {
      panelId: panel.id,
      panelTitle: panel.title,
      startUrl: panel.url,
      ok: true,
      status: response.status,
      finalUrl: currentUrl,
      contentType: contentType.split(';')[0]?.trim() || undefined,
      nonHtml: !isHtml,
      dependencies: report.dependencies,
    };
  } catch (error) {
    const message =
      error instanceof Error && error.name === 'TimeoutError'
        ? 'Zeitüberschreitung beim Abruf der Start-Adresse.'
        : error instanceof Error
          ? error.message
          : 'Die Start-Adresse konnte nicht abgerufen werden.';
    return {
      panelId: panel.id,
      panelTitle: panel.title,
      startUrl: panel.url,
      ok: false,
      dependencies: [],
      error: message,
    };
  }
}

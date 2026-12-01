import type { Research } from '../shared/payloads';

export function formatSubmission(text: string, sourceIds: readonly string[], saved: Research['sources']): string | null {
  const byId = new Map(saved.map((source) => [source.id, source]));
  const entries: string[] = [];

  for (const id of new Set(sourceIds)) {
    const source = byId.get(id);
    if (!source) return null;
    const url = new URL(source.url);
    if (url.username || url.password) return null;
    // Site titles are untrusted and must occupy a single line in the plain-text appendix.
    const title = source.title.replace(/[\s\p{Cc}\p{Bidi_Control}]+/gu, ' ').trim();
    entries.push(title ? `${title} — ${url.href}` : url.href);
  }

  return entries.length ? `${text}\n\nQuellen\n${entries.map((entry, index) => `${index + 1}. ${entry}`).join('\n')}` : text;
}

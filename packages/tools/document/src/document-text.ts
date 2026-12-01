/** Plain text of a serialised Tiptap document (blocks separated by newlines). Used for initial word counts. */
export function documentText(node: unknown): string {
  if (typeof node !== 'object' || node === null) return '';
  const { text, content, type } = node as { text?: unknown; content?: unknown; type?: unknown };
  if (type === 'hardBreak') return '\n';
  if (typeof text === 'string') return text;
  if (!Array.isArray(content)) return '';
  const parts = content.map(documentText);
  const isBlockContainer = content.some((child) => typeof child === 'object' && child !== null && 'content' in child);
  return parts.join(isBlockContainer ? '\n' : '');
}

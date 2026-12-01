/**
 * Word counting based on Unicode Text Segmentation (UAX #29) via `Intl.Segmenter`.
 * Whitespace-splitting would miscount scripts without spaces (Japanese, Chinese, Thai) and
 * would let punctuation-joined text ("a,b,c") through as a single word.
 *
 * Locale "und" keeps the result independent of the machine's UI language.
 */
const segmenter = new Intl.Segmenter('und', { granularity: 'word' });

/**
 * Invisible characters that glue words together visually-separated but are not word breaks
 * under UAX #29 ("hello<WORD JOINER>world" would otherwise count as one word).
 */
const INVISIBLE_GLUE = /[\u2060\uFEFF]/g;

export function countWords(text: string): number {
  let count = 0;
  for (const segment of segmenter.segment(text.replace(INVISIBLE_GLUE, ' '))) {
    if (segment.isWordLike) count += 1;
  }
  return count;
}

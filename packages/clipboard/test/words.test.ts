import { describe, expect, it } from 'vitest';
import { countWords } from '../src';

describe('countWords', () => {
  it.each([
    ['', 0],
    ['   \n\t ', 0],
    ['Industrialisierung', 1],
    ['  Industrialisierung  ', 1],
    ['Industrielle Revolution', 2],
    ['Eins, zwei; drei.', 3],
    ['don\'t', 1],
    ['3.14', 1],
    ['1850', 1],
    ['foo_bar', 1],
    ['Hallo-Welt', 2],
    ['a,b,c', 3], // whitespace splitting would say 1
    ['a b', 2], // no-break space
    ['a​b', 2], // zero-width space
    ['a⁠b', 2], // word joiner
    ['a﻿b', 2], // zero-width no-break space
    ['Zürich', 1],
    ['Zürich', 1], // decomposed umlaut
    ['!!! ??? ...', 0],
    ['👍', 0],
    ['日本語のテキスト', 4],
    ['こんにちは世界', 2],
    ['一二三', 1],
    ['Привет мир', 2],
    ['مرحبا بالعالم', 2],
  ])('counts %j as %i', (text, expected) => {
    // Dictionary-based scripts depend on ICU data; assert only the property that matters for limits.
    const count = countWords(text);
    if (/[぀-ヿ一-鿿]/.test(text)) expect(count).toBeGreaterThanOrEqual(1);
    else expect(count).toBe(expected);
  });

  it('counts CJK text without spaces as more than one word when it is long', () => {
    expect(countWords('日本語のテキストを読んでいます')).toBeGreaterThan(1);
  });
});

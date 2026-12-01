import { describe, expect, it } from 'vitest';
import { randomInt } from 'node:crypto';
import {
  SESSION_CODE_ALPHABET,
  SESSION_CODE_PATTERN,
  formatSessionCode,
  generateSessionCode,
  hasRole,
  normalizeSessionCode,
  parseRedeemError,
} from '../src';

describe('session codes', () => {
  it('has 32 unambiguous symbols', () => {
    expect(SESSION_CODE_ALPHABET).toHaveLength(32);
    expect(new Set(SESSION_CODE_ALPHABET).size).toBe(32);
    for (const ambiguous of ['I', 'O', '0', '1']) expect(SESSION_CODE_ALPHABET).not.toContain(ambiguous);
  });

  it('generates valid codes of length 10', () => {
    for (let i = 0; i < 200; i += 1) expect(generateSessionCode(randomInt)).toMatch(SESSION_CODE_PATTERN);
  });

  it('maps every generator output to a distinct symbol', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 32; i += 1) seen.add(generateSessionCode(() => i).charAt(0));
    expect(seen.size).toBe(32);
  });

  it('is not predictable: 1000 codes are all distinct', () => {
    const codes = new Set(Array.from({ length: 1000 }, () => generateSessionCode(randomInt)));
    expect(codes.size).toBe(1000);
  });

  it.each([
    ['abcde-fghjk', 'ABCDEFGHJK'],
    [' ABCDE FGHJK ', 'ABCDEFGHJK'],
    ['abcdefghjk', 'ABCDEFGHJK'],
    ['AB-CD-EF-GH-JK', 'ABCDEFGHJK'],
  ])('normalises %j', (input, expected) => {
    expect(normalizeSessionCode(input)).toBe(expected);
  });

  it.each(['', 'ABCDE', 'ABCDEFGHJKL', 'ABCDEFGHIO', 'ABCDEFGH01', "ABCDE'; DROP TABLE"])('rejects %j', (input) => {
    expect(normalizeSessionCode(input)).toBeNull();
  });

  it('formats for display', () => {
    expect(formatSessionCode('ABCDEFGHJK')).toBe('ABCDE-FGHJK');
  });
});

describe('helpers', () => {
  it('recognises redeem errors only from the known set', () => {
    expect(parseRedeemError('code_expired')).toBe('code_expired');
    expect(parseRedeemError('permission denied')).toBeNull();
  });

  it('ranks roles', () => {
    expect(hasRole('owner', 'teacher')).toBe(true);
    expect(hasRole('teacher', 'admin')).toBe(false);
    expect(hasRole(null, 'teacher')).toBe(false);
  });
});

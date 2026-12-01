/**
 * Session codes: 10 characters from a 32-symbol alphabet without I, O, 0 and 1 (about 50 bits),
 * shown as `XXXXX-XXXXX`. The database stores and compares the normalised form.
 */
export const SESSION_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const SESSION_CODE_LENGTH = 10;
export const SESSION_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{10}$/;

/** Uniform generation: `randomInt(n)` must return an integer in [0, n) from a CSPRNG (e.g. `crypto.randomInt`). */
export function generateSessionCode(randomInt: (maxExclusive: number) => number): string {
  let code = '';
  for (let i = 0; i < SESSION_CODE_LENGTH; i += 1) {
    code += SESSION_CODE_ALPHABET.charAt(randomInt(SESSION_CODE_ALPHABET.length));
  }
  return code;
}

/** Accepts any capitalisation, dashes and spaces. Returns null when the result is not a valid code. */
export function normalizeSessionCode(input: string): string | null {
  const normalized = input.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return SESSION_CODE_PATTERN.test(normalized) ? normalized : null;
}

export function formatSessionCode(code: string): string {
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}

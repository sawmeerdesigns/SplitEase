/** The rule Supabase enforces (Authentication → Email: length 8, lowercase, uppercase, digit, symbol), checked first so people see why. */
const SYMBOLS = '!@#$%^&*()_+-=[]{};\':"|<>?,./`~';

export const PASSWORD_RULE = 'At least 8 characters, with a lowercase and an uppercase letter, a number and a symbol';

/** What the password still needs, in words, or null when it passes. */
export function passwordProblem(p: string): string | null {
  const missing = [
    !/[a-z]/.test(p) && 'a lowercase letter',
    !/[A-Z]/.test(p) && 'an uppercase letter',
    !/[0-9]/.test(p) && 'a number',
    ![...p].some((ch) => SYMBOLS.includes(ch)) && `a symbol such as ! @ # ?`,
  ].filter(Boolean) as string[];
  if (p.length < 8) return 'Use at least 8 characters' + (missing.length ? `, with ${list(missing)}` : '');
  return missing.length ? `Add ${list(missing)}` : null;
}

const list = (xs: string[]) => (xs.length === 1 ? xs[0] : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

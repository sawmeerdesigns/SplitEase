import type { User } from '../types/index.ts';

export const normalizeName = (n: string) => n.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Everyone a typed name could mean: same full name, or the typed single word is their first name.
 * Never merges anyone: the caller shows these and the user picks (or creates someone new).
 */
export function findNameMatches(users: User[], typed: string): User[] {
  const t = normalizeName(typed);
  if (!t) return [];
  return users.filter((u) => {
    const n = normalizeName(u.name);
    return n === t || (!t.includes(' ') && n.split(' ')[0] === t);
  });
}

/** What tells two same-named people apart: email for accounts, "Guest · note" for guests. */
export function distinguishing(u: User, me: string): string {
  if (u.id === me) return 'You';
  if (u.guest) return ['Guest', u.guest.note.trim() || null, u.guest.createdBy === me ? 'added by you' : null].filter(Boolean).join(' · ');
  return u.email;
}

/** Name for pickers; when someone else shares the exact name, append what tells them apart. */
export function labelFor(u: User, users: User[], me: string): string {
  const clash = users.some((x) => x.id !== u.id && normalizeName(x.name) === normalizeName(u.name));
  const name = u.name.trim();
  return clash ? `${name} (${distinguishing(u, me)})` : u.guest ? `${name} (guest)` : name;
}

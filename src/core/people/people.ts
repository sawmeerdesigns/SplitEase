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

/**
 * How a name sounds, roughly, for names a speech engine spells as heard: "Bashistha", "Vasista" and
 * "Basishta" share a key, as do "Samyak"/"Samyek". ponytail: hand-made rules tuned to Nepali/South Asian
 * names written in English letters; a proper phonetic algorithm if real misses show up.
 */
export function soundKey(name: string): string {
  return name.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')
    .replace(/([bcdgjkpt])h/g, '$1') // bh dh th kh gh ph ch jh -> b d t k g p c j
    .replace(/sh|ss|z/g, 's').replace(/[vw]/g, 'b').replace(/q/g, 'k').replace(/ck|c(?=[aou])|x/g, 'k').replace(/f/g, 'p')
    .replace(/ee|ii|y(?=[^aeiou]|$)/g, 'i').replace(/oo|uu/g, 'u').replace(/[aeiou]h/g, (m) => m[0]).replace(/h$/, '')
    .replace(/[aeiou]+/g, (v) => (v.length > 1 && v !== 'ai' && v !== 'au' ? v[0] : v)) // aa -> a, keeps ai/au
    .replace(/(.)\1+/g, '$1'); // double letters
}

/** Plain edit distance, stopping once it passes max. */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...cur) > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/**
 * People whose name sounds like a name that matched nobody ("bashistha" -> Vasistha), closest first.
 * Looser than the assistant's automatic snapping: these are only offered as "Did you mean…?".
 */
export function suggestPeople(users: User[], heard: string, limit = 3): User[] {
  const h = soundKey(heard);
  if (h.length < 2) return [];
  const scored = users.map((u) => {
    const words = normalizeName(u.name).split(' ');
    const best = Math.min(...[words[0], words.join('')].map((w) => {
      const k = soundKey(w);
      const max = Math.max(1, Math.floor(Math.max(k.length, h.length) / 3));
      const d = distance(h, k, max);
      // a long-enough shared start counts too ("sam" for Samyak), a bit behind a close sound
      return d <= max ? d : k.length >= 3 && h.length >= 3 && (k.startsWith(h) || h.startsWith(k)) ? max : Infinity;
    }));
    return { u, best };
  });
  return scored.filter((x) => x.best < Infinity).sort((a, b) => a.best - b.best).slice(0, limit).map((x) => x.u);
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

// What a nickname or a person name may consist of, and which nicknames look like one another (UTS #39, reduced to
// the alphabets that imitate Latin letters).

// Invisible and reordering characters: controls, format characters (bidi overrides, zero width joiners, soft
// hyphen), private use, unassigned, lone surrogates, line separators and whatever else renders as nothing.
// The emoji variation selectors stay, `nameSkeleton` ignores them.
const forbidden = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}\p{Zl}\p{Zp}]|(?![︎️])\p{Default_Ignorable_Code_Point}/u;
// Alphabets with letters that look alike. A name uses at most one of them; Han, Kana and others are free.
const lookalikeAlphabets = [
  /\p{Script=Latin}/u, /\p{Script=Cyrillic}/u, /\p{Script=Greek}/u, /\p{Script=Armenian}/u,
  /\p{Script=Cherokee}/u, /\p{Script=Coptic}/u, /\p{Script=Lisu}/u,
];

export const mixesAlphabets = (value: string) =>
  lookalikeAlphabets.filter((alphabet) => alphabet.test(value)).length > 1;

// The stored form of a name (NFKC, trimmed), or null if it is empty or must not be shown to others.
export function normalizeNameText(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const name = input.normalize('NFKC').trim();
  return !name || forbidden.test(name) || mixesAlphabets(name) ? null : name;
}

// Cyrillic and Greek letters by the Latin letter they look like, then `I`, `|` and digits.
const lookalikes = new Map<string, string>(Object.entries({
  А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', У: 'Y', Х: 'X', Ѕ: 'S', І: 'I',
  Ј: 'J', Ԁ: 'd', Ԛ: 'Q', Ԝ: 'W', Һ: 'h', Ӏ: 'l',
  а: 'a', е: 'e', к: 'k', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', ѕ: 's', і: 'i', ј: 'j', ԁ: 'd', ԛ: 'q', ԝ: 'w',
  һ: 'h', ӏ: 'l',
  Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P', Τ: 'T', Υ: 'Y', Χ: 'X',
  α: 'a', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', υ: 'u', ϲ: 'c', ϳ: 'j',
  I: 'l', '|': 'l', 1: 'l', 0: 'o',
}));

// Two names with the same skeleton look the same. Case and lookalike letters do not count, diacritics do.
export function nameSkeleton(value: string): string {
  const letters = Array.from(value.normalize('NFKC').replace(/\p{Default_Ignorable_Code_Point}/gu, ''));
  // Twice: a Cyrillic or Greek capital I becomes `I` first and `l` then.
  return letters.map((letter) => {
    const latin = lookalikes.get(letter) ?? letter;
    return lookalikes.get(latin) ?? latin;
  }).join('').toLowerCase();
}

// The same collation as the unique constraint on nicknames (`und-u-ks-level2`).
const nicknameCollator = new Intl.Collator('und', { usage: 'search', sensitivity: 'accent' });

// Names nobody may imitate. Here `i` and `l` count as the same shape, so that "Adm1n" is refused too.
const impersonationSkeleton = (value: string) => nameSkeleton(value).replaceAll('l', 'i');
const protectedSkeletons = new Set(['Admin', 'Administrator', 'Moderator', 'System', 'Leetnet'].map(impersonationSkeleton));

// Why `candidate` cannot be given to an account. `others` are the nicknames of all other accounts.
export function nicknameConflict(candidate: string, others: readonly string[]): 'taken' | 'confusable' | null {
  if (others.some((other) => nicknameCollator.compare(other, candidate) === 0)) return 'taken';
  if (protectedSkeletons.has(impersonationSkeleton(candidate))) return 'confusable';
  const skeleton = nameSkeleton(candidate);
  return others.some((other) => nameSkeleton(other) === skeleton) ? 'confusable' : null;
}

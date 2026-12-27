// Which languages the app speaks and which one a request gets.
export const languages = ['de', 'en'] as const;
export type Language = (typeof languages)[number];
export const defaultLanguage: Language = 'de';

// The cookie holds the choice made without an account, and keeps the sign-in page in the language of the last account.
export const languageCookieName = 'leetnet-language';
// Browsers that chose their language before the rename still send this one; it counts until a new choice.
export const legacyLanguageCookieName = 'lantern-language';
export const chosenLanguageCookie = (read: (name: string) => string | undefined) =>
  read(languageCookieName) ?? read(legacyLanguageCookieName);
export const languageCookieMaxAge = 365 * 24 * 60 * 60;

const locales: Record<Language, string> = { de: 'de-DE', en: 'en-US' };
export const localeOf = (language: Language) => locales[language];

export function isLanguage(value: unknown): value is Language {
  return (languages as readonly unknown[]).includes(value);
}

// A wildcard alone names no language.
const namesALanguage = (header: string | null | undefined) => /[a-z]{2}/i.test((header ?? '').replace(/;[^,]*/g, ''));

// The first language the browser asks for that the app speaks, by weight: "fr, en-GB;q=0.8" is English.
export function languageFromAcceptLanguage(header: string | null | undefined): Language | null {
  const wanted = (header ?? '').split(',').map((part) => {
    const [tag = '', ...parameters] = part.trim().split(';');
    const weight = parameters.map((parameter) => /^\s*q=([0-9.]+)\s*$/i.exec(parameter)?.[1]).find(Boolean);
    return { primary: tag.split('-')[0]!.toLowerCase(), weight: weight === undefined ? 1 : Number(weight) };
  }).filter(({ weight }) => weight > 0).sort((a, b) => b.weight - a.weight);
  return wanted.map(({ primary }) => primary).find(isLanguage) ?? null;
}

// The choice of the account counts first, then the cookie, then the browser. A browser that asks only for languages
// the app does not speak gets English; a request that names none gets the default.
export function resolveLanguage({ account, cookie, acceptLanguage }: {
  account?: Language | null; cookie?: string | null; acceptLanguage?: string | null;
}): Language {
  if (account) return account;
  if (isLanguage(cookie)) return cookie;
  return languageFromAcceptLanguage(acceptLanguage) ?? (namesALanguage(acceptLanguage) ? 'en' : defaultLanguage);
}

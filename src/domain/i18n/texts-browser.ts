// What `#texts` stands for in the browser build (package.json, "imports"): no texts of its own, so that a page only
// downloads those of its language. `LanguageProvider` loads them and registers them before anything renders.
import type { Language } from './languages';
import type { Texts } from './texts-de';

const loaded: Partial<Record<Language, Texts>> = {};

export function registerTexts(language: Language, texts: Texts): void {
  loaded[language] = texts;
}

export function textsFor(language: Language): Texts {
  const texts = loaded[language];
  if (!texts) throw new Error(`The browser has not loaded the texts for "${language}".`);
  return texts;
}

// What `#texts` stands for outside the browser (package.json, "imports"): the server and the tests answer in either
// language.
import type { Language } from './languages';
import { de, type Texts } from './texts-de';
import { en } from './texts-en';

export const textsFor = (language: Language): Texts => (language === 'en' ? en : de);

// Only the browser build has to be told about texts.
export const registerTexts: (language: Language, texts: Texts) => void = () => {};

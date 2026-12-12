// Every text of the interface, through `textsFor`. The server holds both languages, the browser only the one of the
// page (see texts-server.ts and texts-browser.ts).
import type { Language } from './languages';

export { registerTexts, textsFor } from '#texts';
export type { Texts } from './texts-de';

// Each language by its own name, for the controls that switch between them.
export const languageNames: Record<Language, string> = { de: 'Deutsch', en: 'English' };

import type { language as source } from './language.de';

export const language: typeof source = {
  label: 'Language',
  current: (name: string) => `Language: ${name}`,
  saved: 'Your language was saved and applies on all your devices.',
  saveFailed: 'Your language could not be saved. Try again.',
  unknown: 'That language is not available.',
  unreachable: 'The server cannot be reached. Try again.',
};

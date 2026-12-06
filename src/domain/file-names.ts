// What a file may be called and which type it is stored with; the database enforces the same rules.
import { characterCount } from './text';

export const maximumFileNameLength = 255;

// Names are shown and sent in Content-Disposition, never used as a path. Lone surrogates cannot be encoded.
export const isFileName = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '' && characterCount(value) <= maximumFileNameLength
  && !/[\p{Cc}\p{Cs}/\\]/u.test(value);

const mimeType = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/;

// type/subtype in lower case without parameters. Browsers leave unknown types empty.
export function normalizeMimeType(value: unknown): string {
  const type = typeof value === 'string' ? value.split(';')[0]!.trim().toLowerCase() : '';
  return type.length <= 255 && mimeType.test(type) ? type : 'application/octet-stream';
}

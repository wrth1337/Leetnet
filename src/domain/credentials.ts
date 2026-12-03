import { characterCount } from './text';

export const maximumNicknameLength = 32;
export const minimumPasswordLength = 8;
export const maximumPasswordLength = 128;

export function normalizeNickname(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const nickname = input.trim();
  if (!nickname || /[\0\p{Cc}]/u.test(nickname) || characterCount(nickname) > maximumNicknameLength) return null;
  return nickname;
}

export function isAcceptablePassword(input: unknown): input is string {
  return typeof input === 'string' && !input.includes('\0') &&
    input.length >= minimumPasswordLength && input.length <= maximumPasswordLength;
}

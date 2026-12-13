import { normalizeNameText } from './names';
import { characterCount } from './text';

export const maximumNicknameLength = 32;
export const minimumPasswordLength = 8;
export const maximumPasswordLength = 128;

export function normalizeNickname(input: unknown): string | null {
  const nickname = normalizeNameText(input);
  return nickname === null || characterCount(nickname) > maximumNicknameLength ? null : nickname;
}

export function isAcceptablePassword(input: unknown): input is string {
  return typeof input === 'string' && !input.includes('\0') &&
    input.length >= minimumPasswordLength && input.length <= maximumPasswordLength;
}

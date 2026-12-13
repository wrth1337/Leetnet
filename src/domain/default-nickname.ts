import { mixesAlphabets, nicknameConflict } from './names';

export function generateDefaultNickname(
  firstName: string,
  lastName: string,
  existingNicknames: readonly string[],
): string {
  const initialAndName = `${Array.from(firstName)[0] ?? ''}${lastName}`;
  // A first and a last name in different alphabets would give a nickname nobody may have.
  const baseNickname = mixesAlphabets(initialAndName) ? lastName : initialAndName;
  // Occupied also means: it looks like a nickname in use or a protected one.
  const isTaken = (nickname: string) => nicknameConflict(nickname, existingNicknames) !== null;

  if (!isTaken(baseNickname)) return baseNickname;

  for (let suffix = 2n; ; suffix += 1n) {
    const candidate = `${baseNickname}${suffix}`;
    if (!isTaken(candidate)) return candidate;
  }
}

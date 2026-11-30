const nicknameCollator = new Intl.Collator('und', {
  usage: 'search',
  sensitivity: 'accent',
});

export function generateDefaultNickname(
  firstName: string,
  lastName: string,
  existingNicknames: readonly string[],
): string {
  const baseNickname = `${Array.from(firstName)[0] ?? ''}${lastName}`;
  const isTaken = (nickname: string) =>
    existingNicknames.some((existing) => nicknameCollator.compare(existing, nickname) === 0);

  if (!isTaken(baseNickname)) return baseNickname;

  for (let suffix = 2n; ; suffix += 1n) {
    const candidate = `${baseNickname}${suffix}`;
    if (!isTaken(candidate)) return candidate;
  }
}

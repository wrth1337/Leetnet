// The four initial-avatar colours (--avatar-1 … --avatar-4 in the design system). An account keeps its
// colour everywhere: it follows from the account id alone. Ids arrive as decimal strings, which may be
// longer than a safe integer, so the remainder is taken digit by digit.
export function avatarColorOf(id: string | number): 1 | 2 | 3 | 4 {
  const text = String(id);
  let remainder = 0;
  for (const character of text) {
    const digit = character >= '0' && character <= '9' ? Number(character) : character.codePointAt(0)!;
    remainder = (remainder * 10 + digit) % 4;
  }
  return (remainder + 1) as 1 | 2 | 3 | 4;
}

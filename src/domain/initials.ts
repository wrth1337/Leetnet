// Up to two capital letters for the avatar: first letters of first and last name,
// or the first letter of the nickname when the person has no name.
export function initialsOf(firstName: string, lastName: string, nickname: string): string {
  const first = (name: string) => Array.from(name.trim())[0]?.toLocaleUpperCase('de') ?? '';
  const fromName = first(firstName) + first(lastName);
  return fromName || first(nickname) || '?';
}

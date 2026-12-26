// Editing forms send the version they loaded and the server changes only that version (first used by pages). A save
// of an outdated version is answered with 409 and the stored state, so that nothing is overwritten unnoticed.

export const parseVersion = (value: unknown): number | null =>
  typeof value === 'string' && /^[1-9]\d{0,8}$/.test(value) ? Number(value) : null;

// The `reason` of that answer, to tell it from other conflicts.
export const versionConflictReason = 'version-conflict';

export type VersionConflict<Current> = {
  version: number;
  // Null when nobody is known, e.g. because the account was deleted.
  changedBy: string | null;
  changedAt: string;
  // The stored state in the form the editor holds it.
  current: Current;
};

// "Save my version anyway": fields the own input did not touch follow the newer version, so that saving never undoes
// what someone else changed.
export function rebaseFields<Fields extends Record<string, string>>(mine: Fields, base: Fields, theirs: Fields): Fields {
  return Object.fromEntries(Object.keys(theirs).map((key) => [key, mine[key] !== base[key] ? mine[key] : theirs[key]])) as Fields;
}

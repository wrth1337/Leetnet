// The Orga cannot lock itself out: the built-in admin and the acting account are never
// disabled or deleted, and the acting account does not reset its own password here
// (that would end its own session before the new password could be read).
export function isProtectedParticipant(target: { id: string; isBuiltInAdmin: boolean }, actingAccountId: string): boolean {
  return target.isBuiltInAdmin || target.id === actingAccountId;
}

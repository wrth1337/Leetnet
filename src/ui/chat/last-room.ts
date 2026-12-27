// The room an account had open last in this browser. /chat leads there.
const keyOf = (accountId: string) => `leetnet.chat.lastRoom.${accountId}`;

// A browser that refuses storage only loses the memory, not the chat.
export function readLastRoom(accountId: string): string | null {
  try {
    return window.localStorage.getItem(keyOf(accountId));
  } catch {
    return null;
  }
}

export function rememberLastRoom(accountId: string, roomId: string) {
  try {
    window.localStorage.setItem(keyOf(accountId), roomId);
  } catch { /* see above */ }
}

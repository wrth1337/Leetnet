// Brings open connections in line with changed chat permissions: a connection leaves every room its account
// can no longer read and joins the ones it now can. Call it after the change was committed and wait for it,
// so a message sent after the use case answered no longer reaches a connection that lost access.
// The number of queries does not grow with the number of connections.
// Like the hub, it is best effort: a failure is logged and never fails the use case.
import 'server-only';
import { readSessionAccounts } from '../accounts/sessions';
import { chatActor, loadReadableRooms } from '../chat/access';
import { accountChannel, isRoomChannel, roomChannel } from './channels';
import { noteAccessChange, realtimeServer } from './hub';

export async function refreshRoomChannels(accountIds: readonly string[] | 'all') {
  noteAccessChange();
  const server = realtimeServer();
  if (!server) return;
  try {
    const sockets = accountIds === 'all'
      ? await server.fetchSockets()
      : await server.in(accountIds.map(accountChannel)).fetchSockets();
    if (sockets.length === 0) return;
    // Two changes in quick succession: only the refresh started last may set the channels,
    // or an older one could join a room the newer one already left. So claim every connection before loading.
    const claimed = sockets.map((socket) => {
      const data = socket.data as { token: string; refreshRun?: number };
      const run = data.refreshRun = (data.refreshRun ?? 0) + 1;
      return { socket, data, run };
    });
    const accounts = await readSessionAccounts(claimed.map(({ data }) => data.token));
    const readableBy = await loadReadableRooms();
    for (const { socket, data, run } of claimed) {
      if (data.refreshRun !== run) continue;
      const account = accounts.get(data.token);
      if (!account) {
        socket.disconnect(true);
        continue;
      }
      // The same decision as when connecting.
      const readable = new Set(readableBy(chatActor(account)).map(({ id }) => roomChannel(id)));
      for (const channel of socket.rooms) {
        if (isRoomChannel(channel) && !readable.has(channel)) socket.leave(channel);
      }
      socket.join([...readable]);
    }
  } catch (error) {
    console.error('Could not update the room channels of open connections:', error);
  }
}

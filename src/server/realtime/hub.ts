// How use cases reach open connections. Next.js bundles its server code apart from the server entry,
// so both sides meet through a global registry instead of a module variable.
// Call these only after the change was committed. Delivery is best effort: PostgreSQL stays the source
// of truth, and a failed delivery never fails the use case.
import 'server-only';
import type { Server } from 'socket.io';
import { accountChannel, roomChannel, sessionChannel } from './channels';

const key = Symbol.for('lantern.realtime');
const registry = globalThis as typeof globalThis & { [key]?: Server };

export function registerRealtime(server: Server) {
  registry[key] = server;
}

function deliver(action: (server: Server) => void) {
  const server = registry[key];
  if (!server) return;
  try {
    action(server);
  } catch (error) {
    console.error('Could not reach the open connections:', error);
  }
}

export function publishToRoom(roomId: string, event: string, payload: unknown) {
  deliver((server) => server.to(roomChannel(roomId)).emit(event, payload));
}

// Every connection, for changes that can affect any account. The payload must not depend on rights.
export function publishToAll(event: string, payload: unknown) {
  deliver((server) => server.emit(event, payload));
}

// All connections of one account, for example after its rights or favorites changed.
export function publishToAccount(accountId: string, event: string, payload: unknown) {
  deliver((server) => server.to(accountChannel(accountId)).emit(event, payload));
}

// The running Socket.IO server, if this process has one.
export const realtimeServer = () => registry[key];

// Ends the connections that were opened with one session, for example after signing out.
export function closeSession(tokenHash: Buffer) {
  deliver((server) => server.in(sessionChannel(tokenHash)).disconnectSockets(true));
}

// Ends every connection of one account, for example after its sessions were deleted.
export function closeAccount(accountId: string) {
  deliver((server) => server.in(accountChannel(accountId)).disconnectSockets(true));
}

// Ends the connections of all other sessions of one account; the one that changed its password stays.
export function closeOtherSessions(accountId: string, keepTokenHash: Buffer) {
  deliver((server) => server.in(accountChannel(accountId)).except(sessionChannel(keepTokenHash)).disconnectSockets(true));
}

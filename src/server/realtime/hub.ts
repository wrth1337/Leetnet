// How use cases reach open connections. Next.js bundles its server code apart from the server entry,
// so both sides meet through a global registry instead of a module variable.
// Call these only after the change was committed. Delivery is best effort: PostgreSQL stays the source
// of truth, and a failed delivery never fails the use case.
import 'server-only';
import type { Server } from 'socket.io';
import { bundleSignals } from '@/domain/signal-bundling';
import { accountChannel, roomChannel, sessionChannel } from './channels';

const key = Symbol.for('leetnet.realtime');
const bundlesKey = Symbol.for('leetnet.realtime.bundles');
const registry = globalThis as typeof globalThis & { [key]?: Server; [bundlesKey]?: Map<string, () => void> };

// Hints to everybody that make every open tab load again. Changes come in bursts, for example while a tournament
// runs, so these are sent at most once per window.
const bundled = new Set(['notifications:changed', 'tournaments:changed', 'polls:changed', 'files:changed']);
const bundleWindowMs = 500;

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
  const send = () => deliver((server) => server.emit(event, payload));
  if (!bundled.has(event)) return send();
  const bundles = registry[bundlesKey] ??= new Map();
  let signal = bundles.get(event);
  if (!signal) bundles.set(event, signal = bundleSignals(send, bundleWindowMs));
  signal();
}

// All connections of one account, for example after its rights or favorites changed; `except` leaves out the one
// with this id.
export function publishToAccount(accountId: string, event: string, payload: unknown, except?: string) {
  deliver((server) => {
    const channel = server.to(accountChannel(accountId));
    (except ? channel.except(except) : channel).emit(event, payload);
  });
}

const versionKey = Symbol.for('leetnet.realtime.access');
const versions = globalThis as typeof globalThis & { [versionKey]?: number };

// Counts the changes to who may be connected or read a room. A connection that is still being checked is not yet
// reached by them, so it compares the number before and after and reads again if it moved.
export const accessVersion = () => versions[versionKey] ?? 0;
export const noteAccessChange = () => { versions[versionKey] = accessVersion() + 1; };

// The running Socket.IO server, if this process has one.
export const realtimeServer = () => registry[key];

// Ends the connections that were opened with one session, for example after signing out.
export function closeSession(tokenHash: Buffer) {
  noteAccessChange();
  deliver((server) => server.in(sessionChannel(tokenHash)).disconnectSockets(true));
}

// Ends every connection of one account, for example after its sessions were deleted.
export function closeAccount(accountId: string) {
  noteAccessChange();
  deliver((server) => server.in(accountChannel(accountId)).disconnectSockets(true));
}

// Ends the connections of all other sessions of one account; the one that changed its password stays.
export function closeOtherSessions(accountId: string, keepTokenHash: Buffer) {
  noteAccessChange();
  deliver((server) => server.in(accountChannel(accountId)).except(sessionChannel(keepTokenHash)).disconnectSockets(true));
}

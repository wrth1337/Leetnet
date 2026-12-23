// Presence measurement of `npm run perf`: 150 Socket.IO connections open at the same moment (the wave after a
// restart, spread over the accounts of the seed) and close again. An observer that stays connected counts the
// events it receives, and the memory of the Node process is compared before and after.
import { setTimeout as sleep } from 'node:timers/promises';
import { io, type Socket } from 'socket.io-client';
import { residentMb } from './chat-load';

export type PresenceResult = {
  connections: number; accounts: number;
  // Time until all connections are open, in ms.
  connectMs: number;
  // Every connection is told the list once.
  lists: number; listBytes: number;
  // What the observer receives during the connection wave and during the disconnection wave.
  connectEvents: number; disconnectEvents: number; largestEventBytes: number;
  // Accounts shown online at the end of the connection wave (all), and left after the disconnection wave (the observer's).
  onlineAfterConnect: number; onlineAfterDisconnect: number;
  rssBeforeMb: number; rssAfterMb: number;
};

// Longer than the wait of 5 s plus the window of 2 s.
const settle = () => sleep(8_000);
const size = (value: unknown) => Buffer.byteLength(JSON.stringify(value));

function open(origin: string, cookie: string) {
  const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie: cookie, Origin: origin }, reconnection: false, forceNew: true });
  const ready = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('A presence client did not connect.')), 30_000);
    socket.once('connect', () => { clearTimeout(timer); resolve(); });
    socket.once('connect_error', (error) => { clearTimeout(timer); reject(new Error(error.message)); });
  });
  return { socket, ready };
}

export async function measurePresence(origin: string, cookies: string[], pid: number, connections: number): Promise<PresenceResult> {
  // The chat measurement before has just closed its connections; let their accounts go offline first.
  await settle();
  const rssBeforeMb = await residentMb(pid);
  const observer = open(origin, cookies[0]!);
  await observer.ready;
  const online = new Set<string>();
  const seen = { events: 0, largest: 0 };
  observer.socket.on('presence:list', ({ online: list }: { online: string[] }) => list.forEach((id) => online.add(id)));
  observer.socket.on('presence:changed', (change: { online: string[]; offline: string[] }) => {
    seen.events += 1;
    seen.largest = Math.max(seen.largest, size(change));
    change.online.forEach((id) => online.add(id));
    change.offline.forEach((id) => online.delete(id));
  });

  // The observer's own account is announced before the wave starts.
  await settle();
  seen.events = 0;
  seen.largest = 0;
  const lists = { count: 0, bytes: 0 };
  const clients: Socket[] = [];
  const started = performance.now();
  const opened = Array.from({ length: connections }, (_, index) => {
    const client = open(origin, cookies[index % cookies.length]!);
    client.socket.on('presence:list', (list: unknown) => { lists.count += 1; lists.bytes += size(list); });
    clients.push(client.socket);
    return client.ready;
  });
  try {
    await Promise.all(opened);
    const connectMs = Math.round(performance.now() - started);
    await settle();
    const connect = { ...seen };
    const onlineAfterConnect = online.size;

    seen.events = 0;
    for (const client of clients) client.disconnect();
    await settle();
    const rssAfterMb = await residentMb(pid);
    return {
      connections, accounts: cookies.length, connectMs, lists: lists.count, listBytes: lists.bytes,
      connectEvents: connect.events, disconnectEvents: seen.events, largestEventBytes: seen.largest,
      onlineAfterConnect, onlineAfterDisconnect: online.size, rssBeforeMb, rssAfterMb,
    };
  } finally {
    for (const client of clients) client.disconnect();
    observer.socket.disconnect();
  }
}

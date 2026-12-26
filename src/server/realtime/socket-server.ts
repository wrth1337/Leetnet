// The Socket.IO entry: who may connect, and which channels a connection receives.
import 'server-only';
import type { IncomingMessage, Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { canAccessChat } from '@/domain/chat-permissions';
import type { ChatTargetRef } from '@/domain/chat-targets';
import { readMentionIds } from '@/domain/mentions';
import { isSameOrigin } from '@/domain/same-origin';
import { readSession, readSessionCookie, readTokenHash } from '../accounts/sessions';
import { chatActor, loadChatTarget, loadReadableRooms } from '../chat/access';
import { sendMessage } from '../chat/messages';
import { toggleReaction } from '../chat/reactions';
import { createClientReader, type ClientReader } from '../client-address';
import { isFeatureEnabled } from '../features';
import { accountChannel, roomChannel, sessionChannel } from './channels';
import { accessVersion, registerRealtime } from './hub';
import { presence, presenceEvents } from './presence';

// refreshRun: see refresh.ts.
type SocketData = { token: string; session: string; accountId: string; showOnlineStatus: boolean; channels: string[]; refreshRun?: number };
type JoinResult = { ok: true } | { ok: false; error: 'not-found' | 'unavailable' | 'feature-off' };
type Events = Record<string, (...values: unknown[]) => void>;
type ChatSocket = Socket<Events, Events, Events, SocketData>;

// Enough for the tabs of one browser; every connection costs queries here and work whenever access changes.
const maximumConnectionsPerSession = 10;

// Takes one of the session's places until the transport closes; false when all are taken. Synchronous, so that
// parallel handshakes cannot take more places than there are.
function connectionLimit() {
  const held = new Map<string, Set<ChatSocket['conn']>>();
  return (session: string, connection: ChatSocket['conn']) => {
    // Closed while authenticating: its "close" has passed, and a place taken now would never be freed.
    if (connection.readyState !== 'open') return true;
    const connections = held.get(session) ?? new Set();
    if (connections.has(connection)) return true;
    if (connections.size >= maximumConnectionsPerSession) return false;
    held.set(session, connections.add(connection));
    connection.once('close', () => {
      connections.delete(connection);
      if (connections.size === 0) held.delete(session);
    });
    return true;
  };
}

// Browsers always send Origin when they open a WebSocket, so other sites cannot use the session cookie.
// Upgrades do not pass the request handler of the server entry, so the client is read here again.
function fromThisApp(request: IncomingMessage, readClient: ClientReader) {
  return isSameOrigin(request.headers.origin, `${readClient(request).protocol}:`, request.headers.host);
}

// Repeats `check` until no access changed while it ran, so that its answer still holds when the caller acts on it
// without waiting in between.
async function whileUnchanged<Result>(check: () => Promise<Result>): Promise<Result> {
  let version: number;
  let result: Result;
  do {
    version = accessVersion();
    result = await check();
  } while (version !== accessVersion());
  return result;
}

async function authenticate(socket: ChatSocket) {
  const token = readSessionCookie(socket.request.headers.cookie);
  const account = await readSession(token);
  const tokenHash = readTokenHash(token);
  if (!account || !token || !tokenHash) return false;
  const rooms = (await loadReadableRooms())(chatActor(account));
  socket.data.token = token;
  socket.data.session = sessionChannel(tokenHash);
  socket.data.accountId = account.id;
  socket.data.showOnlineStatus = account.showOnlineStatus;
  socket.data.channels = [accountChannel(account.id), socket.data.session, ...rooms.map(({ id }) => roomChannel(id))];
  return true;
}

// Only rooms can be joined; direct messages reach their participants through the account channels.
function readRoomId(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return null;
  const { kind, id } = value as Record<string, unknown>;
  return kind === 'room' && typeof id === 'string' ? id : null;
}

// The chat a message is sent to. Direct conversations are named by the partner, who may not have one yet.
function readTargetRef(value: unknown): ChatTargetRef | null {
  if (typeof value !== 'object' || value === null) return null;
  const { kind, id, accountId } = value as Record<string, unknown>;
  if (kind === 'room' && typeof id === 'string') return { kind, id };
  return kind === 'direct' && typeof accountId === 'string' ? { kind, accountId } : null;
}

// Joins one room later on, for example one that appeared after connecting.
async function join(socket: ChatSocket, value: unknown): Promise<JoinResult> {
  const roomId = readRoomId(value);
  const result = await whileUnchanged(async (): Promise<JoinResult | 'signed-out'> => {
    const account = await readSession(socket.data.token);
    if (!account) return 'signed-out';
    if (!await isFeatureEnabled('chat')) return { ok: false, error: 'feature-off' };
    const target = roomId === null ? null : await loadChatTarget({ kind: 'room', id: roomId });
    // Unknown and forbidden rooms look the same.
    return target && canAccessChat(chatActor(account), target, 'read') ? { ok: true } : { ok: false, error: 'not-found' };
  });
  if (result === 'signed-out') {
    socket.disconnect(true);
    return { ok: false, error: 'not-found' };
  }
  if (result.ok) await socket.join(roomChannel(roomId!));
  return result;
}

// Stores a message of this connection's account; the use case distributes it after the commit.
async function send(socket: ChatSocket, value: unknown) {
  const account = await readSession(socket.data.token);
  if (!account) {
    socket.disconnect(true);
    return { ok: false, error: 'not-found' };
  }
  // Connections stay open while the chat is off; they just cannot do anything.
  if (!await isFeatureEnabled('chat')) return { ok: false, error: 'feature-off' };
  const { chat: chatValue, clientMessageId, body, mentions } = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  const target = readTargetRef(chatValue);
  if (!target) return { ok: false, error: 'not-found' };
  // With mentions switched off the text stays plain and nothing is stored beside it.
  const mentionIds = await isFeatureEnabled('mentions') ? readMentionIds(mentions) : [];
  const result = await sendMessage(chatActor(account), target, clientMessageId, body, mentionIds);
  return typeof result === 'string' ? { ok: false, error: result } : { ok: true, message: result.message };
}

// Toggles the reaction of this connection's account; the use case distributes the result after the commit.
async function react(socket: ChatSocket, value: unknown) {
  const account = await readSession(socket.data.token);
  if (!account) {
    socket.disconnect(true);
    return { ok: false, error: 'not-found' };
  }
  if (!await isFeatureEnabled('chat')) return { ok: false, error: 'feature-off' };
  if (!await isFeatureEnabled('reactions')) return { ok: false, error: 'feature-off' };
  const { messageId, emoji } = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  const result = await toggleReaction(chatActor(account), messageId, emoji);
  return typeof result === 'string' ? { ok: false, error: result } : { ok: true, ...result };
}

// Answers an event that expects an acknowledgement; failures reach the client as "unavailable".
function answer(socket: ChatSocket, event: string, work: (value: unknown) => Promise<unknown>) {
  socket.on(event, (value: unknown, reply: unknown) => {
    if (typeof reply !== 'function') return;
    work(value).then(
      (result) => reply(result),
      (error: unknown) => {
        console.error(`Could not handle ${event}:`, error);
        reply({ ok: false, error: 'unavailable' });
      },
    );
  });
}

// Counts the connection for its account and tells it once who is online. Later changes follow as batches.
function trackPresence(socket: ChatSocket) {
  const tracker = presence();
  tracker.connect(socket.data.accountId, socket.data.showOnlineStatus);
  socket.once('disconnect', () => tracker.disconnect(socket.data.accountId));
  isFeatureEnabled('presence').then(
    (enabled) => { if (enabled && socket.connected) socket.emit(presenceEvents.list, { online: tracker.online() }); },
    (error: unknown) => console.error('Could not send the presence list:', error),
  );
}

export function attachRealtime(httpServer: HttpServer, readClient: ClientReader = createClientReader(undefined)) {
  const io = new Server<Events, Events, Events, SocketData>(httpServer, {
    // The client is part of the app bundle. WebSocket only: it always carries an Origin header.
    serveClient: false,
    transports: ['websocket'],
    // Upgrades on other paths belong to Next.js.
    destroyUpgrade: false,
    maxHttpBufferSize: 64 * 1024,
    allowRequest: (request, decide) => decide(null, fromThisApp(request, readClient)),
  });

  const takePlace = connectionLimit();
  io.use((socket, next) => {
    whileUnchanged(() => authenticate(socket)).then(
      (accepted) => {
        if (!accepted) return next(new Error('unauthorized'));
        next(takePlace(socket.data.session, socket.conn) ? undefined : new Error('too-many-connections'));
      },
      (error: unknown) => {
        console.error('Could not authenticate a connection:', error);
        next(new Error('unavailable'));
      },
    );
  });

  io.on('connection', (socket) => {
    // Synchronous with the in-memory adapter: nothing published after "connect" is missed.
    void socket.join(socket.data.channels);
    answer(socket, 'chat:join', (value) => join(socket, value));
    answer(socket, 'chat:send', (value) => send(socket, value));
    answer(socket, 'chat:react', (value) => react(socket, value));
    trackPresence(socket);
  });

  registerRealtime(io);
  return io;
}

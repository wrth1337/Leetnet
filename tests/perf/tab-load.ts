// Chat measurement with browser behaviour of `npm run perf`: Socket.IO clients that also send the HTTP requests a
// browser tab sends when a message arrives. The rules mirror the client code and have to change with it:
// - unread counters, counted in the tab and loaded only where it cannot know them: src/ui/chat/unread-chats.tsx
// - bell: src/ui/notifications/use-notifications.tsx
// - reading the shown room: src/ui/chat/use-read-tracking.ts, paced by src/domain/read-reports.ts
// - one request at a time per loaded address: src/ui/realtime/use-live-data.ts
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { io, type Socket } from 'socket.io-client';
import { createReadReporter } from '../../src/domain/read-reports';
import { comparePositions, type ReadPosition } from '../../src/domain/unread';
import { quantile, residentMb, round } from './chat-load';

// What a tab does besides holding the connection: nothing, show another area (unread counters and bell), or show
// the room the messages arrive in (in addition, it reports them as read).
export const situations = ['socket', 'elsewhere', 'room'] as const;
export type Situation = (typeof situations)[number];

export type TabsResult = {
  tabs: number; situation: Situation; messages: number; lost: number; duplicated: number;
  p50Ms: number; p95Ms: number; maxMs: number;
  requests: number; requestErrors: number; requestsPerSecond: number; requestsPerTabMessage: number;
  // Of the Node process: share of one core and resident memory (highest sample).
  cpuPercent: number; rssMb: number;
  // Event loop delay of the measuring process: what it adds to the delivery times itself.
  generatorLagP95Ms: number;
};

// As in unread-chats.tsx.
const unreadDelayMs = 300;

export type Account = { cookie: string; accountId: string };
type Counter = { requests: number; errors: number; inFlight: number; timers: number };

// The CPU time the process has used in seconds, from /proc (Linux, 100 clock ticks per second).
async function cpuSeconds(pid: number) {
  const stat = await readFile(`/proc/${pid}/stat`, 'utf8');
  // The fields after the process name, which may contain spaces: utime and stime are the 14th and 15th in all.
  const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
  return (Number(fields[11]) + Number(fields[12])) / 100;
}

function openTab(origin: string, { cookie, accountId }: Account, roomId: string, situation: Situation, counter: Counter) {
  const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie: cookie, Origin: origin }, reconnection: false, forceNew: true });
  const received = new Map<string, { at: number; count: number }>();
  let closed = false;

  // The newest message received and the one read up to, as the counters know them.
  let arrived: ReadPosition | null = null;
  let readTo: ReadPosition | null = null;

  const request = async (path: string, body?: unknown) => {
    counter.requests += 1;
    counter.inFlight += 1;
    try {
      const response = await fetch(new URL(path, origin), {
        method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
        headers: { Cookie: cookie, Origin: origin, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        redirect: 'manual', signal: AbortSignal.timeout(60_000),
      });
      await response.arrayBuffer();
      if (response.status !== 200) counter.errors += 1;
      return response.status === 200;
    } catch {
      counter.errors += 1;
      return false;
    } finally {
      counter.inFlight -= 1;
    }
  };

  // A signal while the request runs asks for one more afterwards.
  const loader = (path: string) => {
    let loading = false;
    let again = false;
    const load = async () => {
      if (loading) {
        again = true;
        return;
      }
      loading = true;
      do {
        again = false;
        await request(path);
      } while (again && !closed);
      loading = false;
    };
    return Object.assign(load, { busy: () => loading });
  };
  const loadUnread = loader('/chat/unread');
  const loadBell = loader('/notifications');

  // The delay starts with the first signal and is not extended.
  let unreadTimer: NodeJS.Timeout | undefined;
  const unreadChanged = () => {
    if (unreadTimer) return;
    counter.timers += 1;
    unreadTimer = setTimeout(() => {
      unreadTimer = undefined;
      counter.timers -= 1;
      void loadUnread();
    }, unreadDelayMs);
  };

  // The tab names its connection, so it is not signalled, and the bell lists nothing of this room.
  const reporter = createReadReporter((reports) => request('/notifications/read', {
    entries: reports.map(({ messageId }) => ({ kind: 'message', messageId })), connection: reports.at(-1)!.connection,
  }));

  socket.on('chat:message', ({ message }: { message: { id: string; createdAt: string; clientMessageId: string; sender: { id: string } } }) => {
    const seen = received.get(message.clientMessageId);
    if (seen) seen.count += 1;
    else received.set(message.clientMessageId, { at: performance.now(), count: 1 });
    // Own messages are neither counted nor reported.
    if (situation === 'socket' || message.sender.id === accountId) return;
    arrived = message;
    if (situation === 'room') {
      readTo = message;
      reporter.report(roomId, { messageId: message.id, connection: socket.id, settled: () => {} });
    }
  });
  if (situation !== 'socket') {
    socket.on('notifications:changed', () => void loadBell());
    // Another tab of the account has read. The bell is loaded only if it may still list something of the room, the
    // counters only if that leaves messages unread.
    socket.on('chat:read', ({ upTo }: { upTo: ReadPosition }) => {
      if (loadBell.busy()) void loadBell();
      if (readTo && comparePositions(upTo, readTo) <= 0) return;
      readTo = upTo;
      if (arrived && comparePositions(upTo, arrived) < 0) unreadChanged();
    });
    socket.on('chat:rooms', () => { void loadBell(); unreadChanged(); });
    socket.on('features:changed', () => { void loadBell(); unreadChanged(); });
    socket.on('chat:removed', unreadChanged);
  }
  const connected = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('A tab did not connect.')), 30_000);
    socket.once('connect', () => { clearTimeout(timer); resolve(); });
    socket.once('connect_error', (error) => { clearTimeout(timer); reject(new Error(error.message)); });
  });

  return {
    socket: socket as Socket, received, connected, idle: reporter.idle,
    // What a page loads once it is connected.
    start: async () => {
      if (situation !== 'socket') await Promise.all([loadUnread(), loadBell()]);
    },
    close: () => {
      closed = true;
      reporter.stop();
      clearTimeout(unreadTimer);
      socket.disconnect();
    },
  };
}

// Until no tab has a request running or waiting, twice in a row.
async function drain(counter: Counter, tabs: { idle: () => boolean }[]) {
  let quiet = 0;
  for (let waited = 0; quiet < 2; waited += 500) {
    assert.ok(waited < 120_000, `The tabs did not come to rest: ${counter.inFlight} requests are still running.`);
    await sleep(500);
    quiet = counter.inFlight === 0 && counter.timers === 0 && tabs.every((tab) => tab.idle()) ? quiet + 1 : 0;
  }
}

export async function measureTabs(
  origin: string, accounts: Account[], roomId: string, pid: number,
  { tabs, situation, messagesPerSecond, seconds }: { tabs: number; situation: Situation; messagesPerSecond: number; seconds: number },
): Promise<TabsResult> {
  const counter: Counter = { requests: 0, errors: 0, inFlight: 0, timers: 0 };
  // The tabs are spread over the accounts; the first one of each account is the one that writes.
  const open = Array.from({ length: tabs }, (_, index) => openTab(origin, accounts[index % accounts.length]!, roomId, situation, counter));
  const senders = open.slice(0, accounts.length);

  const send = async (number: number) => {
    const sender = senders[(number * 7) % senders.length]!;
    const clientMessageId = randomUUID();
    const at = performance.now();
    const reply = await sender.socket.timeout(60_000)
      .emitWithAck('chat:send', { chat: { kind: 'room', id: roomId }, clientMessageId, body: `Tabs ${situation} ${number}` })
      .catch(() => ({ ok: false })) as { ok: boolean };
    return { clientMessageId, at, ok: reply.ok };
  };

  try {
    await Promise.all(open.map((tab) => tab.connected));
    await Promise.all(open.map((tab) => tab.start()));
    // One message before the measurement, so reading tabs have caught up with what was unread before.
    assert.ok((await send(0)).ok, 'The first message was not accepted.');
    await drain(counter, open);
    for (const tab of open) tab.received.clear();
    counter.requests = 0;
    counter.errors = 0;
    // The test build records every query; an empty list keeps that out of the memory.
    await fetch(new URL('/test-queries', origin), { method: 'POST' });

    const lag = monitorEventLoopDelay({ resolution: 10 });
    lag.enable();
    let rssMb = await residentMb(pid);
    const sampler = setInterval(() => void residentMb(pid).then((value) => { rssMb = Math.max(rssMb, value); }), 500);
    const cpuStart = await cpuSeconds(pid);
    const started = performance.now();
    const sends: ReturnType<typeof send>[] = [];
    let elapsed: number;
    let cpu: number;
    try {
      for (let number = 1; number <= messagesPerSecond * seconds; number++) {
        sends.push(send(number));
        await sleep(Math.max(0, started + number * (1000 / messagesPerSecond) - performance.now()));
      }
      await Promise.all(sends);
      await drain(counter, open);
      elapsed = (performance.now() - started) / 1000;
      cpu = (await cpuSeconds(pid)) - cpuStart;
    } finally {
      clearInterval(sampler);
      lag.disable();
    }

    const sent = await Promise.all(sends);
    const latencies: number[] = [];
    let lost = 0;
    let duplicated = 0;
    for (const tab of open) {
      for (const { clientMessageId, at, ok } of sent) {
        const seen = tab.received.get(clientMessageId);
        if (!ok || !seen) lost += 1;
        else {
          latencies.push(seen.at - at);
          duplicated += seen.count - 1;
        }
      }
    }
    return {
      tabs, situation, messages: sent.length, lost, duplicated,
      p50Ms: round(quantile(latencies, 0.5)), p95Ms: round(quantile(latencies, 0.95)), maxMs: round(Math.max(0, ...latencies)),
      requests: counter.requests, requestErrors: counter.errors, requestsPerSecond: round(counter.requests / elapsed),
      requestsPerTabMessage: Math.round(counter.requests / (tabs * sent.length) * 100) / 100,
      cpuPercent: Math.round(cpu / elapsed * 100), rssMb,
      generatorLagP95Ms: round(lag.percentile(95) / 1e6),
    };
  } finally {
    for (const tab of open) tab.close();
  }
}

// Chat measurement of `npm run perf`: 60 Socket.IO clients sit in "Allgemein"; every client sends one message
// within one second, so 60 messages arrive at 60 clients (3 600 deliveries per burst). Repeating the burst shows
// whether the memory of the Node process keeps growing.
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { io, type Socket } from 'socket.io-client';

export type BurstResult = { sent: number; deliveries: number; expected: number; lost: number; duplicated: number;
  p50Ms: number; p95Ms: number; maxMs: number; ackP95Ms: number; rssMb: number };

export const round = (value: number) => Math.round(value * 10) / 10;
export const quantile = (values: number[], share: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)] ?? 0;
};

// Resident memory of the process in MB, from /proc (Linux).
export async function residentMb(pid: number) {
  const status = await readFile(`/proc/${pid}/status`, 'utf8');
  return Math.round(Number(status.match(/VmRSS:\s+(\d+) kB/)?.[1] ?? 0) / 1024);
}

export async function measureChat(origin: string, cookies: string[], roomId: string, pid: number, bursts: number) {
  const received = cookies.map(() => new Map<string, { at: number; count: number }>());
  const sockets: Socket[] = cookies.map((cookie, index) => {
    const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie: cookie, Origin: origin }, reconnection: false, forceNew: true });
    socket.on('chat:message', ({ message }: { message: { clientMessageId: string } }) => {
      const seen = received[index]!.get(message.clientMessageId);
      if (seen) seen.count += 1;
      else received[index]!.set(message.clientMessageId, { at: performance.now(), count: 1 });
    });
    return socket;
  });
  try {
    await Promise.all(sockets.map((socket, index) => new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Client ${index} did not connect.`)), 15_000);
      socket.once('connect', () => { clearTimeout(timer); resolve(); });
      socket.once('connect_error', (error) => { clearTimeout(timer); reject(new Error(`Client ${index}: ${error.message}`)); });
    })));
    const results: BurstResult[] = [];
    for (let burst = 0; burst < bursts; burst++) {
      for (const map of received) map.clear();
      const sentAt = new Map<string, number>();
      const acks: number[] = [];
      let failed = 0;
      const started = performance.now();
      await Promise.all(sockets.map(async (socket, index) => {
        // Spread over one second, in a random order of clients.
        await sleep(((index * 37) % sockets.length) * (1000 / sockets.length));
        const clientMessageId = randomUUID();
        const at = performance.now();
        sentAt.set(clientMessageId, at);
        const reply = await socket.timeout(10_000).emitWithAck('chat:send', { chat: { kind: 'room', id: roomId }, clientMessageId, body: `Last ${burst + 1}.${index + 1}` })
          .catch(() => ({ ok: false })) as { ok: boolean };
        acks.push(performance.now() - at);
        if (!reply.ok) failed += 1;
      }));
      await sleep(2000);
      const latencies: number[] = [];
      let lost = 0;
      let duplicated = 0;
      for (const map of received) {
        for (const [id, at] of sentAt) {
          const seen = map.get(id);
          if (!seen) lost += 1;
          else {
            latencies.push(seen.at - at);
            if (seen.count > 1) duplicated += seen.count - 1;
          }
        }
      }
      results.push({
        sent: sentAt.size - failed, deliveries: latencies.length, expected: sentAt.size * sockets.length, lost: lost + failed, duplicated,
        p50Ms: round(quantile(latencies, 0.5)), p95Ms: round(quantile(latencies, 0.95)), maxMs: round(Math.max(...latencies)),
        ackP95Ms: round(quantile(acks, 0.95)), rssMb: await residentMb(pid),
      });
      console.log(`Chat burst ${burst + 1}: p95 ${results.at(-1)!.p95Ms} ms, max ${results.at(-1)!.maxMs} ms, lost ${lost}, duplicated ${duplicated}, ${results.at(-1)!.rssMb} MB (${Math.round(performance.now() - started)} ms)`);
      // Rate limit: 20 messages per 10 seconds and account.
      await sleep(1000);
    }
    return results;
  } finally {
    for (const socket of sockets) socket.disconnect();
  }
}

// `npm run perf:load`: 60 signed-in clients call the same entry again and again at once, one entry after the other.
// Measures throughput, latency and how long requests waited for one of the ten database connections.
// docs/performance.md explains the method.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { prepare } from './prepare';
import { size } from './seed';
import type { Ids } from './targets';

const warmUpMs = 5_000;
const measureMs = 15_000;
const folder = fileURLToPath(new URL('../../.cache/perf/', import.meta.url));

const targets = (ids: Ids) => [
  { name: 'GET /tournaments/[id]/data', path: `/tournaments/${ids.knockout}/data` },
  { name: '/tournaments/[id]', path: `/tournaments/${ids.knockout}` },
  { name: '/tournaments/[id]/bracket', path: `/tournaments/${ids.knockout}/bracket` },
  { name: 'GET /tournaments/[id]/data (Team)', path: `/tournaments/${ids.team}/data` },
  { name: '/', path: '/' },
  { name: 'GET /notifications', path: '/notifications' },
  { name: 'GET /chat/list', path: '/chat/list' },
  { name: 'GET /chat/unread', path: '/chat/unread' },
  { name: 'GET /chat/rooms/[id]/messages', path: `/chat/rooms/${ids.busyRoom}/messages` },
];

const quantile = (sorted: number[], share: number) => sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)] ?? 0;
const round = (value: number) => Math.round(value * 10) / 10;

test('measure the application under 60 concurrent clients', { timeout: 30 * 60_000 }, async (t) => {
  const { app, ids, cookieOf } = await prepare(t);
  const cookies: string[] = [];
  for (let n = 1; n <= size.accounts; n++) cookies.push(await cookieOf(`perf${String(n).padStart(2, '0')}`));
  const pool = new URL('/test-pool', app.origin);

  const results = [];
  for (const { name, path } of targets(ids)) {
    // Every client asks again as soon as it has the answer, until `until`.
    const run = async (until: number) => {
      const ms: number[] = [];
      let errors = 0;
      await Promise.all(cookies.map(async (cookie) => {
        while (performance.now() < until) {
          const started = performance.now();
          const response = await fetch(new URL(path, app.origin), { headers: { Cookie: cookie }, redirect: 'manual', signal: AbortSignal.timeout(60_000) });
          await response.arrayBuffer();
          if (response.status === 200) ms.push(performance.now() - started);
          else errors += 1;
        }
      }));
      return { ms, errors };
    };
    await run(performance.now() + warmUpMs);
    await fetch(pool, { method: 'POST' });
    const started = performance.now();
    const { ms, errors } = await run(started + measureMs);
    const seconds = (performance.now() - started) / 1000;
    const { waitMs, maxQueue } = await (await fetch(pool)).json() as { waitMs: number[]; maxQueue: number };
    assert.ok(ms.length > 0 && waitMs.length > 0, `${name} got no answers:\n${app.output().slice(-2000)}`);
    ms.sort((a, b) => a - b);
    waitMs.sort((a, b) => a - b);
    const result = {
      name, requests: ms.length, errors, perSecond: round(ms.length / seconds),
      p50Ms: round(quantile(ms, 0.5)), p95Ms: round(quantile(ms, 0.95)), maxMs: round(ms.at(-1)!),
      checkoutsPerRequest: round(waitMs.length / (ms.length + errors)),
      waitP50Ms: round(quantile(waitMs, 0.5)), waitP95Ms: round(quantile(waitMs, 0.95)), waitMaxMs: round(waitMs.at(-1)!), maxQueue,
    };
    results.push(result);
    console.log(`${name.padEnd(36)} ${result.perSecond}/s, p95 ${result.p95Ms} ms, pool wait p95 ${result.waitP95Ms} ms, ${errors} errors`);
  }

  await mkdir(folder, { recursive: true });
  await writeFile(`${folder}load.json`, JSON.stringify(results, null, 2));
  await writeFile(`${folder}load.md`, [
    '# perf load', '',
    `Measured ${new Date().toISOString()}: ${size.accounts} clients at once, ${measureMs / 1000} s per target after ${warmUpMs / 1000} s warm-up, pool of 10.`, '',
    '| Target | Requests/s | p50 ms | p95 ms | Max ms | Errors | Checkouts/request | Wait p50 ms | Wait p95 ms | Wait max ms | Max queue |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...results.map((r) => `| ${r.name} | ${r.perSecond} | ${r.p50Ms} | ${r.p95Ms} | ${r.maxMs} | ${r.errors} | ${r.checkoutsPerRequest} | ${r.waitP50Ms} | ${r.waitP95Ms} | ${r.waitMaxMs} | ${r.maxQueue} |`),
    '',
  ].join('\n'));
});

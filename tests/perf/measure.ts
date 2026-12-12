// `npm run perf`: builds the production app (through the test runner), fills a large database, calls every page and
// HTTP entry and writes server time and the number of database queries per call, plus the plans of the most
// expensive queries, to .cache/perf/. docs/performance.md explains the method and holds the baseline.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { cpus, totalmem } from 'node:os';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import test from 'node:test';
import pg from 'pg';
import { startInstalledWebApp } from '../fixtures/web-app';
import { budgets, type TargetKind } from './budgets';
import { measureBrowser, views, type AssetResult, type VitalsResult } from './browser';
import { measureChat, residentMb, type BurstResult } from './chat-load';
import { seedStatements, size, writeFileContents } from './seed';
import { notMeasured, targets, type Ids, type Role } from './targets';

const password = 'Admin-Test-123';
const warmUps = 3;
const queryBudget = (name: string, kind: keyof typeof budgets.queries) => budgets.queriesOf[name] ?? budgets.queries[kind];
const runs = 20;
const folder = fileURLToPath(new URL('../../.cache/perf/', import.meta.url));

type Query = { text: string; values: unknown[]; ms: number };
type Measurement = {
  name: string; kind: TargetKind; status: number; ms: number[]; firstByteMs: number[]; queries: number[]; queryMs: number[]; bytes: number;
};

const quantile = (values: number[], share: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)] ?? 0;
};
const round = (value: number) => Math.round(value * 10) / 10;
const normalize = (text: string) => text.replace(/\s+/g, ' ').trim();

test('measure the application against a large database', { timeout: 30 * 60_000 }, async (t) => {
  const app = await startInstalledWebApp(t, password, { env: { LANTERN_SESSION_SWEEP_SECONDS: '3600' } });
  const sql = app.installation.sql;
  const one = async (statement: string) => {
    const value = await sql(statement);
    assert.ok(value, `No result for: ${statement}`);
    return value.split('\n')[0]!;
  };

  console.log('Seeding ...');
  const seedStart = performance.now();
  for (const statement of seedStatements) await sql(statement);
  await sql('ANALYZE');
  await writeFileContents(app.filesDir, (await sql('SELECT storage_key FROM files')).split('\n'));
  assert.equal(await one('SELECT count(*) FROM files'), String(size.files));
  assert.ok(Number(await one('SELECT count(*) FROM chat_messages')) >= size.roomMessages + size.conversationMessages);
  console.log(`Seeded in ${Math.round((performance.now() - seedStart) / 1000)} s.`);

  const title = (name: string) => one(`SELECT id FROM tournaments WHERE title = '${name}'`);
  const ids: Ids = {
    room: await one("SELECT id FROM chat_rooms WHERE name = 'Raum 1'"),
    busyRoom: await one('SELECT id FROM chat_rooms WHERE is_system'),
    conversationPartner: await one(`SELECT CASE WHEN c.first_account_id = p.id THEN c.second_account_id ELSE c.first_account_id END
      FROM direct_conversations c, accounts p WHERE p.nickname = 'perf01' AND p.id IN (c.first_account_id, c.second_account_id) ORDER BY c.id LIMIT 1`),
    announcement: await one("SELECT id FROM announcements WHERE title = 'Ankündigung 101'"),
    page: await one("SELECT id FROM pages WHERE title = 'Seite 3'"),
    subpage: await one("SELECT id FROM pages WHERE title = 'Unterseite 7'"),
    category: await one("SELECT id FROM file_categories WHERE name = 'Kategorie 1'"),
    file: await one("SELECT id FROM files WHERE category_id = (SELECT id FROM file_categories WHERE name = 'Kategorie 1') ORDER BY id LIMIT 1"),
    scheduleItem: await one("SELECT id FROM schedule_items ORDER BY id LIMIT 1"),
    knockout: await title('K.-o.-Turnier 32'),
    groups: await title('Gruppenturnier'),
    league: await title('Liga'),
    leaderboard: await title('Ranglisten-Test'),
    team: await title('Teamturnier'),
    open: await title('Offenes Turnier 2'),
    account: await one("SELECT id FROM accounts WHERE nickname = 'perf02'"),
    participants: [],
  };

  const cookieOf = async (nickname: string) => {
    const response = await app.login(nickname, password);
    const cookie = response.headers.getSetCookie().find((value) => value.startsWith('lantern_session='));
    assert.ok(cookie, `${nickname} could not sign in (${response.status}).`);
    return cookie.split(';')[0]!;
  };
  const cookies: Record<Role, string | undefined> = { admin: await cookieOf('Admin'), participant: await cookieOf('perf01'), anonymous: undefined };

  const queries = async () => (await (await fetch(new URL('/test-queries', app.origin))).json()) as { entries: Query[]; inFlight: number };
  // Work after the response (a broadcast after the commit) counts for the request: wait until no query is running
  // and none has finished for 25 ms.
  const settled = async () => {
    let seen = await queries();
    for (;;) {
      await sleep(25);
      const next = await queries();
      if (next.entries.length === seen.entries.length && next.inFlight === 0) return next.entries;
      seen = next;
    }
  };

  const allQueries = new Map<string, { count: number; totalMs: number; maxMs: number; values: unknown[] }>();
  const measurements: Measurement[] = [];

  for (const target of targets(ids)) {
    const measurement: Measurement = { name: target.name, kind: target.kind, status: 0, ms: [], firstByteMs: [], queries: [], queryMs: [], bytes: 0 };
    for (let run = 0; run < warmUps + runs; run++) {
      await fetch(new URL('/test-queries', app.origin), { method: 'POST' });
      const path = typeof target.path === 'function' ? target.path(run) : target.path;
      const body = target.login
        ? new URLSearchParams({ nickname: `perf${String(11 + run).padStart(2, '0')}`, password })
        : target.body?.(run);
      const headers: Record<string, string> = { Origin: app.origin };
      const cookie = cookies[target.role];
      if (cookie) headers.Cookie = cookie;
      if (target.json) headers['Content-Type'] = 'application/json';
      const started = performance.now();
      const response = await fetch(new URL(path, app.origin), { method: target.method ?? 'GET', headers, body, redirect: 'manual', signal: AbortSignal.timeout(60_000) });
      const firstByte = performance.now() - started;
      const bytes = (await response.arrayBuffer()).byteLength;
      const elapsed = performance.now() - started;
      assert.ok((target.expect ?? [200]).includes(response.status),
        `${target.name} answered ${response.status} (run ${run}):\n${app.output().slice(-2000)}`);
      const recorded = await settled();
      if (run < warmUps) continue;
      measurement.status = response.status;
      measurement.bytes = bytes;
      measurement.ms.push(elapsed);
      measurement.firstByteMs.push(firstByte);
      measurement.queries.push(recorded.length);
      measurement.queryMs.push(recorded.reduce((sum, query) => sum + query.ms, 0));
      for (const query of recorded) {
        const key = normalize(query.text);
        const known = allQueries.get(key) ?? { count: 0, totalMs: 0, maxMs: 0, values: query.values };
        known.count += 1;
        known.totalMs += query.ms;
        known.maxMs = Math.max(known.maxMs, query.ms);
        allQueries.set(key, known);
      }
    }
    measurements.push(measurement);
    console.log(`${target.name.padEnd(60)} ${round(quantile(measurement.ms, 0.5))} ms, ${quantile(measurement.queries, 0.5)} queries`);
  }

  const rssAfterRequestsMb = await residentMb(app.pid());

  console.log('\nBrowser: assets and Web Vitals ...');
  const browser = await measureBrowser(app.origin, { admin: cookies.admin!, participant: cookies.participant! }, views(ids));

  console.log('\nChat under load ...');
  const chatCookies: string[] = [];
  for (let n = 1; n <= size.accounts; n++) chatCookies.push(await cookieOf(`perf${String(n).padStart(2, '0')}`));
  const bursts = await measureChat(app.origin, chatCookies, ids.busyRoom, app.pid(), budgets.chat.bursts);
  const memory = { afterRequestsMb: rssAfterRequestsMb, afterLoadMb: bursts.at(-1)!.rssMb, growthMb: bursts.at(-1)!.rssMb - bursts[1]!.rssMb };

  // The plans of the most expensive and most frequent queries.
  const database = new pg.Client({
    host: app.database.LANTERN_DB_HOST, port: Number(app.database.LANTERN_DB_PORT), database: app.database.LANTERN_DB_NAME,
    user: app.database.LANTERN_DB_USER, password: app.database.LANTERN_DB_PASSWORD,
  });
  await database.connect();
  const byTotal = [...allQueries].sort((a, b) => b[1].totalMs - a[1].totalMs).slice(0, 10);
  const byCount = [...allQueries].sort((a, b) => b[1].count - a[1].count).slice(0, 5);
  const chosen = new Map([...byTotal, ...byCount]);
  const plans: { text: string; count: number; meanMs: number; maxMs: number; plan: string; sequentialScans: string[] }[] = [];
  try {
    for (const [text, stat] of chosen) {
      const restored = stat.values.map((value) => (value && typeof value === 'object' && (value as { type?: string }).type === 'Buffer'
        ? Buffer.from((value as unknown as { data: number[] }).data) : value));
      let plan = '';
      const sequentialScans: string[] = [];
      try {
        // Statements that change data run in a transaction that is rolled back.
        await database.query('BEGIN');
        const json = await database.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${text}`, restored);
        const walk = (node: Record<string, unknown>) => {
          if (node['Node Type'] === 'Seq Scan') {
            const looked = (Number(node['Actual Rows']) + Number(node['Rows Removed by Filter'] ?? 0)) * Number(node['Actual Loops'] ?? 1);
            if (looked > budgets.sequentialScanRows) sequentialScans.push(`${String(node['Relation Name'])} (${looked} rows)`);
          }
          for (const child of (node.Plans as Record<string, unknown>[] | undefined) ?? []) walk(child);
        };
        walk((json.rows[0]['QUERY PLAN'] as { Plan: Record<string, unknown> }[])[0]!.Plan);
        // The text form runs in a transaction of its own, so the first run cannot change what the second one sees.
        await database.query('ROLLBACK');
        await database.query('BEGIN');
        const lines = await database.query(`EXPLAIN (ANALYZE, BUFFERS) ${text}`, restored);
        plan = lines.rows.map((row: Record<string, string>) => row['QUERY PLAN']).join('\n');
      } catch (error) {
        plan = `No plan: ${(error as Error).message}`;
      } finally {
        await database.query('ROLLBACK');
      }
      plans.push({ text, count: stat.count, meanMs: round(stat.totalMs / stat.count), maxMs: round(stat.maxMs), plan, sequentialScans });
    }
  } finally {
    await database.end();
  }

  await mkdir(folder, { recursive: true });
  const result = {
    measuredAt: new Date().toISOString(),
    machine: { cpu: cpus()[0]?.model, cores: cpus().length, memoryGb: Math.round(totalmem() / 2 ** 30) },
    node: process.version,
    runs, warmUps, size,
    targets: measurements.map((m) => ({
      name: m.name, kind: m.kind, status: m.status, bytes: m.bytes,
      medianMs: round(quantile(m.ms, 0.5)), p95Ms: round(quantile(m.ms, 0.95)), firstByteMedianMs: round(quantile(m.firstByteMs, 0.5)),
      queries: { min: Math.min(...m.queries), median: quantile(m.queries, 0.5), max: Math.max(...m.queries) },
      queryMsMedian: round(quantile(m.queryMs, 0.5)),
    })),
    assets: browser.assets, vitals: browser.vitals, chat: { clients: size.accounts, bursts }, memory,
    queries: plans, notMeasured,
  };
  await writeFile(`${folder}result.json`, JSON.stringify(result, null, 2));
  await writeFile(`${folder}report.md`, report(result));
  console.log(`\nResult: ${folder}result.json and ${folder}report.md`);
});

type Result = {
  measuredAt: string; machine: { cpu?: string; cores: number; memoryGb: number }; node: string;
  targets: { name: string; kind: TargetKind; status: number; bytes: number; medianMs: number; p95Ms: number; firstByteMedianMs: number;
    queries: { min: number; median: number; max: number }; queryMsMedian: number }[];
  assets: AssetResult[]; vitals: VitalsResult[]; chat: { clients: number; bursts: BurstResult[] };
  memory: { afterRequestsMb: number; afterLoadMb: number; growthMb: number };
  queries: { text: string; count: number; meanMs: number; maxMs: number; plan: string; sequentialScans: string[] }[];
  notMeasured: string[];
};

function report(result: Result) {
  const lines = [
    '# perf report', '',
    `Measured ${result.measuredAt} on ${result.machine.cpu ?? 'unknown CPU'} (${result.machine.cores} cores, ${result.machine.memoryGb} GB), Node ${result.node}.`,
    `Median and p95 of ${runs} calls after ${warmUps} warm-up calls; "over" marks a violated budget.`, '',
  ];
  for (const kind of ['page', 'read', 'write'] as const) {
    lines.push(`## ${kind}`, '', '| Target | Status | Median ms | p95 ms | First byte ms | Queries (min/median/max) | Query ms | KB | Budget |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const target of result.targets.filter((entry) => entry.kind === kind)) {
      const time = kind === 'write' && target.name === 'POST /login' ? budgets.time.login : budgets.time[kind];
      const over = [
        target.p95Ms > time.p95Ms ? `p95 > ${time.p95Ms}` : '',
        'medianMs' in time && target.medianMs > time.medianMs ? `median > ${time.medianMs}` : '',
        target.queries.max > queryBudget(target.name, kind) ? `queries > ${queryBudget(target.name, kind)}` : '',
        target.queries.min !== target.queries.max ? 'queries vary' : '',
      ].filter(Boolean);
      lines.push(`| ${target.name} | ${target.status} | ${target.medianMs} | ${target.p95Ms} | ${target.firstByteMedianMs} | ${target.queries.min}/${target.queries.median}/${target.queries.max} | ${target.queryMsMedian} | ${Math.round(target.bytes / 102.4) / 10} | ${over.length ? `over: ${over.join(', ')}` : 'ok'} |`);
    }
    lines.push('');
  }
  lines.push('## Assets per route', '', 'JavaScript and CSS of a first visit, gzip (level 6), in KB. Specific: JavaScript that not every measured route loads.', '',
    '| Route | JS files | JS KB | Specific JS KB | CSS KB | Budget |', '| --- | --- | --- | --- | --- | --- |');
  for (const entry of result.assets) {
    const over = [
      entry.scriptKb > budgets.assets.scriptKb ? `JS > ${budgets.assets.scriptKb}` : '',
      entry.specificKb > budgets.assets.specificScriptKb ? `specific > ${budgets.assets.specificScriptKb}` : '',
      entry.styleKb > budgets.assets.styleKb ? `CSS > ${budgets.assets.styleKb}` : '',
    ].filter(Boolean);
    lines.push(`| ${entry.name} | ${entry.scriptFiles} | ${entry.scriptKb} | ${entry.specificKb} | ${entry.styleKb} | ${over.length ? `over: ${over.join(', ')}` : 'ok'} |`);
  }
  lines.push('', '## Web Vitals', '', 'Median of 3 first visits in Chromium at 1280 x 800 without throttling; INP is the longest of one click and three Tab presses.', '',
    '| View | LCP ms | INP ms | CLS | Budget |', '| --- | --- | --- | --- | --- |');
  for (const entry of result.vitals) {
    const over = [
      entry.lcpMs > budgets.vitals.lcpMs ? `LCP > ${budgets.vitals.lcpMs}` : '',
      entry.inpMs > budgets.vitals.inpMs ? `INP > ${budgets.vitals.inpMs}` : '',
      entry.cls > budgets.vitals.cls ? `CLS > ${budgets.vitals.cls}` : '',
    ].filter(Boolean);
    lines.push(`| ${entry.name} | ${entry.lcpMs} | ${entry.inpMs} | ${entry.cls} | ${over.length ? `over: ${over.join(', ')}` : 'ok'} |`);
  }
  lines.push('', '## Chat under load', '', `${result.chat.clients} clients in "Allgemein"; each burst: every client sends one message within one second. Delivery time = send to receipt at a client.`, '',
    '| Burst | Deliveries | Lost | Duplicated | p50 ms | p95 ms | Max ms | Ack p95 ms | RSS MB | Budget |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  result.chat.bursts.forEach((b, index) => {
    const over = [
      b.lost ? 'lost' : '', b.duplicated ? 'duplicated' : '',
      b.p95Ms > budgets.chat.p95Ms ? `p95 > ${budgets.chat.p95Ms}` : '', b.maxMs > budgets.chat.maxMs ? `max > ${budgets.chat.maxMs}` : '',
    ].filter(Boolean);
    lines.push(`| ${index + 1} | ${b.deliveries}/${b.expected} | ${b.lost} | ${b.duplicated} | ${b.p50Ms} | ${b.p95Ms} | ${b.maxMs} | ${b.ackP95Ms} | ${b.rssMb} | ${over.length ? `over: ${over.join(', ')}` : 'ok'} |`);
  });
  lines.push('', '## Memory', '',
    `RSS of the Node process: ${result.memory.afterRequestsMb} MB after the HTTP measurements, ${result.memory.afterLoadMb} MB after the last burst`
    + ` (budget ${budgets.memory.rssMb} MB for both); growth from burst 2 to the last: ${result.memory.growthMb} MB (budget ${budgets.memory.growthMb} MB).`
    + `${result.memory.afterRequestsMb > budgets.memory.rssMb || result.memory.afterLoadMb > budgets.memory.rssMb || result.memory.growthMb > budgets.memory.growthMb ? ' **Over budget.**' : ''}`, '');
  lines.push('## Queries', '', 'The ten queries with the most total time and the five most frequent ones.', '');
  for (const query of result.queries) {
    const flags = [
      query.meanMs > budgets.query.meanMs ? `mean > ${budgets.query.meanMs} ms` : '',
      query.maxMs > budgets.query.maxMs ? `max > ${budgets.query.maxMs} ms` : '',
      query.sequentialScans.length ? `sequential scan: ${query.sequentialScans.join(', ')}` : '',
    ].filter(Boolean);
    lines.push(`- ${query.count} calls, mean ${query.meanMs} ms, max ${query.maxMs} ms${flags.length ? ` (**over:** ${flags.join('; ')})` : ''}`, '', '  ```sql', `  ${query.text}`, '  ```', '', '  ```', ...query.plan.split('\n').map((line) => `  ${line}`), '  ```', '');
  }
  lines.push('## Not measured', '', ...result.notMeasured.map((entry) => `- ${entry}`), '');
  return lines.join('\n');
}

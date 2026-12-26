// The performance budgets (docs/performance.md, "Budgets"). `npm run perf` compares every measurement with them;
// `npm run check:perf` fails when a count or a plan is over its budget, or a time or memory value repeatedly.
export type TargetKind = 'page' | 'read' | 'write';

export const budgets = {
  // Server time as the client sees it on localhost, in milliseconds.
  time: {
    page: { medianMs: 80, p95Ms: 150 },
    read: { p95Ms: 50 },
    write: { p95Ms: 100 },
    // Hashing the password with scrypt is the point of a sign-in.
    login: { p95Ms: 400 },
  },
  // Database queries one request makes, including BEGIN and COMMIT.
  queries: { page: 12, read: 6, write: 10 },
  // Targets with their own limit (docs/performance.md): those that gather several sources in one request, and the
  // team tournament, whose teams are read with plain queries.
  queriesOf: { '/': 15, 'GET /notifications': 9, 'GET /tournaments/[id]/data (Team)': 7,
    'POST /announcements/[id]/poll/vote': 11, 'GET /screen/data': 11, '/screen': 13 } as Readonly<Record<string, number>>,
  // A single query, in milliseconds.
  query: { meanMs: 10, maxMs: 50 },
  // A sequential scan that looks at this many rows or more in one of the most expensive queries is a finding.
  sequentialScanRows: 1000,
  // Transferred (gzip) when a route is opened for the first time, in KB.
  assets: { scriptKb: 250, specificScriptKb: 60, styleKb: 40 },
  vitals: { lcpMs: 1000, inpMs: 100, cls: 0.05 },
  // 60 clients, a burst of 60 messages within one second; a lost or duplicated message is always a failure.
  chat: { p95Ms: 150, maxMs: 500, bursts: 5 },
  // Browser tabs in one room (tab-load.ts): every count in every situation, 4 messages per second for 20 s. A lost or
  // duplicated message is always a failure. The limits of time and requests hold for 150 tabs that show the room.
  tabs: { counts: [60, 150], messagesPerSecond: 4, seconds: 20, visibleRoom: { tabs: 150, p95Ms: 200, requestsPerTabMessage: 1 } },
  // Resident memory of the Node process: the highest value while pages render (V8 collects late, about 470 MB),
  // the value after the chat load and its growth from the second to the last burst.
  // 150 connections open at once and close again (restart wave), watched by one client that stays: at most this many
  // events per wave and bytes per event, every connection is told the list once, and the memory returns.
  presence: { connections: 150, eventsPerWave: 3, bytesPerEvent: 2048, growthMb: 20 },
  memory: { peakRequestsMb: 600, rssMb: 300, growthMb: 20 },
} as const;

// Budgets that are knowingly not met yet: the report shows them, but they do not fail `check:perf`.
export const knownDeviations: { subject: string; metrics: string[]; reason: string }[] = [
  {
    subject: 'tabs 150 room', metrics: ['delivery p95 ms', 'requests per tab and message'],
    reason: 'Every room message makes a tab load several times; steps 0.12-06 and 0.12-07 change that.',
  },
];

// Sequential scans that read the whole table on purpose; `query` is the beginning of the normalized statement.
export const knownScans: { query: string; tables: string[]; reason: string }[] = [
  {
    query: 'SELECT (SELECT count(*) FROM chat_messages', tables: ['chat_messages', 'files', 'accounts'],
    reason: 'The totals of the projector view count whole tables, at most once a minute.',
  },
  {
    query: 'SELECT t.id::text AS "tournamentId"', tables: ['tournament_entries', 'accounts', 'tournament_team_members'],
    reason: 'The brackets of all tournaments of the home page; the row counts come from the loops over the accounts.',
  },
  {
    query: 'SELECT g.id::text AS id, g.name, g.color', tables: ['group_memberships'],
    reason: 'The group list of the administration shows every member of every group.',
  },
];

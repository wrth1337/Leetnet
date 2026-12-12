// The performance budgets (docs/performance.md, "Budgets"). `npm run perf` compares every measurement with them;
// step 0.8-11 turns a violation of a "count" or "plan" budget into a failure and one of a "time" budget into a
// failure when it repeats. The browser, chat and memory budgets come from 0.8-08a.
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
  // Targets that gather several sources in one request and have their own limit (docs/performance.md, 0.8-10a).
  queriesOf: { '/': 15, 'GET /notifications': 8 } as Readonly<Record<string, number>>,
  // A single query, in milliseconds.
  query: { meanMs: 10, maxMs: 50 },
  // A sequential scan that looks at this many rows or more in one of the most expensive queries is a finding.
  sequentialScanRows: 1000,
  // Transferred (gzip) when a route is opened for the first time, in KB.
  assets: { scriptKb: 250, specificScriptKb: 60, styleKb: 40 },
  vitals: { lcpMs: 1000, inpMs: 100, cls: 0.05 },
  // 60 clients, a burst of 60 messages within one second; a lost or duplicated message is always a failure.
  chat: { p95Ms: 150, maxMs: 500, bursts: 5 },
  // Resident memory of the Node process after the load, and its growth from the second to the last burst.
  memory: { rssMb: 300, growthMb: 20 },
} as const;

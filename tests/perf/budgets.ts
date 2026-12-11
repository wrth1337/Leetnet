// The performance budgets (docs/performance.md, "Budgets"). `npm run perf` compares every measurement with them;
// step 0.8-11 turns a violation of a "count" or "plan" budget into a failure and one of a "time" budget into a
// failure when it repeats. Browser and chat measurements (0.8-08a) get their entries in docs/performance.md only.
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
  // A single query, in milliseconds.
  query: { meanMs: 10, maxMs: 50 },
  // A sequential scan that looks at this many rows or more in one of the most expensive queries is a finding.
  sequentialScanRows: 1000,
} as const;

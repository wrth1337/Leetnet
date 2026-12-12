// Test build only: records how long every checkout from the database pool waits for a connection and how long the
// queue got, for the load measurement of `npm run perf:load`.
import pg from 'pg';

type Waits = { waitMs: number[]; maxQueue: number };
const recorder = globalThis as typeof globalThis & { lanternPoolWaits?: Waits };

// pool.query() checks a connection out through connect() too, so patching it sees every checkout. This relies on
// `pg` being an external package: the route and the application then share one module, and so one prototype.
function record() {
  if (recorder.lanternPoolWaits) return recorder.lanternPoolWaits;
  const waits: Waits = { waitMs: [], maxQueue: 0 };
  recorder.lanternPoolWaits = waits;
  const original = pg.Pool.prototype.connect as (...args: unknown[]) => unknown;
  (pg.Pool.prototype as unknown as { connect: unknown }).connect = function (this: pg.Pool, callback?: (...args: unknown[]) => void) {
    const started = performance.now();
    const done = () => waits.waitMs.push(performance.now() - started);
    let result: unknown;
    if (callback) {
      result = original.call(this, (...args: unknown[]) => {
        done();
        callback(...args);
      });
    } else {
      result = original.call(this);
      void (result as Promise<unknown>).then(done, done);
    }
    waits.maxQueue = Math.max(waits.maxQueue, this.waitingCount);
    return result;
  };
  return waits;
}

export async function POST() {
  const waits = record();
  waits.waitMs.length = 0;
  waits.maxQueue = 0;
  return new Response(null, { status: 204 });
}

export async function GET() {
  return Response.json(record());
}

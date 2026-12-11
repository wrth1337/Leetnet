// Test build only: records every database query of the process, for the measurements of `npm run perf`.
import pg from 'pg';

type Entry = { text: string; values: unknown[]; ms: number };
type Recorder = typeof globalThis & { lanternQueries?: Entry[]; lanternInFlight?: number };
const recorder = globalThis as Recorder;

// Patches pg.Client, which both pools of the process (Next.js and the server bundle) and every transaction use.
// Pool.query ends up in Client.query, so patching only the client counts each query once. Queries given as
// submittables (cursors, streams) are not recorded; the app uses none.
function record() {
  if (recorder.lanternQueries) return recorder.lanternQueries;
  const entries: Entry[] = [];
  recorder.lanternQueries = entries;
  recorder.lanternInFlight = 0;
  const original = pg.Client.prototype.query as (...args: unknown[]) => unknown;
  (pg.Client.prototype as unknown as { query: unknown }).query = function (this: pg.Client, ...args: unknown[]) {
    const [first, second] = args;
    const config = typeof first === 'object' && first !== null ? first as { text?: string; values?: unknown[] } : undefined;
    const text = typeof first === 'string' ? first : config?.text ?? '';
    const values = Array.isArray(second) ? second : config?.values ?? [];
    const started = performance.now();
    recorder.lanternInFlight = (recorder.lanternInFlight ?? 0) + 1;
    const done = () => {
      recorder.lanternInFlight = (recorder.lanternInFlight ?? 1) - 1;
      entries.push({ text, values, ms: performance.now() - started });
    };
    const last = args.length - 1;
    if (typeof args[last] === 'function') {
      const callback = args[last] as (...callbackArgs: unknown[]) => unknown;
      args[last] = (...callbackArgs: unknown[]) => {
        done();
        return callback(...callbackArgs);
      };
    }
    const result = original.apply(this, args) as { then?: (resolve: () => void, reject: () => void) => unknown } | undefined;
    if (typeof args[last] !== 'function' && typeof result?.then === 'function') result.then(done, done);
    return result;
  };
  return entries;
}

export async function POST() {
  record().length = 0;
  return new Response(null, { status: 204 });
}

export async function GET() {
  const entries = record();
  return Response.json({ entries, inFlight: recorder.lanternInFlight ?? 0 });
}

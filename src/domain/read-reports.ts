// The read reports of one tab: at most one request per interval, naming only the newest message of each chat.

const readReportIntervalMs = 2_000;

export type ReadReport = {
  messageId: string;
  // The live connection of the tab, which is not told about its own reading.
  connection: string | undefined;
  // Whether the server saved it. A report that a newer one of its chat replaced is never settled.
  settled: (saved: boolean) => void;
};

export function createReadReporter(send: (reports: ReadReport[]) => Promise<boolean>, intervalMs = readReportIntervalMs) {
  const waiting = new Map<string, ReadReport>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let sending = false;
  let sentAt = -Infinity;

  const run = async () => {
    clearTimeout(timer);
    timer = undefined;
    const reports = [...waiting.values()];
    if (reports.length === 0) return;
    waiting.clear();
    sending = true;
    sentAt = Date.now();
    const saved = await send(reports);
    sending = false;
    for (const report of reports) report.settled(saved);
    schedule();
  };

  // The first report goes out at once, the next ones one interval after the last request started.
  function schedule() {
    if (timer || sending || waiting.size === 0) return;
    const wait = sentAt + intervalMs - Date.now();
    if (wait <= 0) void run();
    else timer = setTimeout(() => void run(), wait);
  }

  return {
    report(chat: string, report: ReadReport) {
      waiting.set(chat, report);
      schedule();
    },
    // Sends what waits right away, for a page that is about to be left.
    flush: () => void run(),
    idle: () => !sending && waiting.size === 0,
    stop() {
      clearTimeout(timer);
      waiting.clear();
    },
  };
}

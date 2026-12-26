// The memory the server still holds once V8 has collected its garbage. Without that, the value after a load depends
// on whether V8 happened to have released its young generation (about 110 MB) before the measurement.
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { residentMb } from './chat-load';

// `output` is what the server printed: the inspector announces its address there.
export async function retainedMb(pid: number, output: string) {
  const address = [...output.matchAll(/Debugger listening on (ws:\/\/\S+)/g)].at(-1)?.[1];
  assert.ok(address, 'The server runs without the inspector.');
  const socket = new WebSocket(address);
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('The inspector did not collect garbage in time.')), 30_000);
      socket.addEventListener('error', () => { clearTimeout(timer); reject(new Error('The inspector connection failed.')); });
      socket.addEventListener('open', () => socket.send(JSON.stringify({ id: 1, method: 'HeapProfiler.collectGarbage' })));
      socket.addEventListener('message', (event) => {
        const reply = JSON.parse(String(event.data)) as { id?: number; error?: { message: string } };
        if (reply.id !== 1) return;
        clearTimeout(timer);
        if (reply.error) reject(new Error(reply.error.message));
        else resolve();
      });
    });
  } finally {
    socket.close();
  }
  // Freed pages go back to the system shortly after the collection.
  await sleep(3000);
  return residentMb(pid);
}

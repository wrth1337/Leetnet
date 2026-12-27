// Server entry for development and production: Next.js and Socket.IO share one process and one port.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { parseArgs } from 'node:util';
import next from 'next';
import { requestBodyLimit } from '../domain/request-size';
import { sweepExpiredSessions } from './accounts/sessions';
import { createClientReader, ownNetworks, stampClient } from './client-address';
import { serveDownload } from './files/download';
import { httpsEnabled, operatingSetting } from './environment';
import { prepareFileStorage, uploadChunkBytes } from './files/storage';
import { sweepUploads } from './files/uploads';
import { sweepPageImages } from './page-images';
import { attachRealtime } from './realtime/socket-server';
import { limitRequestBody } from './request-size';
import { loadTimeZone } from './time-zone';

const { values } = parseArgs({
  options: {
    hostname: { type: 'string', short: 'H', default: '0.0.0.0' },
    port: { type: 'string', short: 'p', default: process.env.PORT || '3000' },
  },
});
const hostname = values.hostname;
const port = Number(values.port);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`Invalid port: ${values.port}`);

const chunkBytes = uploadChunkBytes();
// An invalid list stops the start.
const readClient = createClientReader([operatingSetting('TRUSTED_PROXIES'), ...(httpsEnabled() ? ownNetworks() : [])].join(' '));
// Requests arrive only after listen() below, when `handle` is set.
const server = createServer((request, response) => {
  stampClient(request, readClient(request));
  // Before anything reads the body.
  const limit = requestBodyLimit({ method: request.method ?? '', url: request.url ?? '' }, chunkBytes);
  if (!limitRequestBody(request, response, limit)) return;
  serveDownload(request, response).then((served) => served ? undefined : handle(request, response)).catch((error: unknown) => {
    console.error('Request failed:', error);
    response.destroy();
  });
});
// A server that cannot store files does not start.
await prepareFileStorage().catch((error: unknown) => {
  console.error(`File storage is not usable (LEETNET_FILES_DIR): ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
await loadTimeZone();
// Next.js attaches its own upgrade handler (hot reloading) to the same server.
// Only NODE_ENV=development starts the development mode. Without NODE_ENV the server runs in production mode.
const app = next({ dev: process.env.NODE_ENV === 'development', hostname, port, httpServer: server });
await app.prepare();
const handle = app.getRequestHandler();
const realtime = attachRealtime(server, readClient);

// How often expired sessions are removed; tests shorten it.
const sweepSeconds = Number(operatingSetting('SESSION_SWEEP_SECONDS') ?? 60);
if (!(sweepSeconds > 0)) throw new Error(`Invalid LEETNET_SESSION_SWEEP_SECONDS: ${operatingSetting('SESSION_SWEEP_SECONDS')}`);
const sweepAbandonedUploads = () => sweepUploads().catch((error: unknown) => console.error('Could not free abandoned uploads:', error));
const sweepUnusedImages = () => sweepPageImages().catch((error: unknown) => console.error('Could not remove unused page images:', error));
// Uploads abandoned and images unused before a restart are freed right away.
await sweepAbandonedUploads();
await sweepUnusedImages();
const sweep = setInterval(() => {
  sweepExpiredSessions().catch((error: unknown) => console.error('Could not remove expired sessions:', error));
  void sweepAbandonedUploads();
  void sweepUnusedImages();
}, sweepSeconds * 1000);

server.once('error', (error) => {
  console.error('Could not start the server:', error);
  process.exit(1);
});
server.listen(port, hostname, () => {
  console.log(`Ready on http://${hostname}:${(server.address() as AddressInfo).port}`);
});

function shutDown() {
  clearInterval(sweep);
  // Open connections must not delay the stop of the container.
  setTimeout(() => process.exit(0), 5_000).unref();
  // Disconnects all sockets and closes the HTTP server.
  realtime.close(() => void app.close().finally(() => process.exit(0)));
  server.closeIdleConnections();
}
process.once('SIGTERM', shutDown);
process.once('SIGINT', shutDown);

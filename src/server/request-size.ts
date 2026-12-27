// Enforces the size limit of a request body at the server entry: 413 and a closed connection.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Socket } from 'node:net';
import { clientAddressHeader } from './client-address';

// How long a refused connection still takes, and throws away, what the client was already sending.
const lingerMs = 1_000;

// Closing while bytes are unread or arriving resets the connection, and the reset can overtake the answer. So only
// the sending side is closed, and the connection ends a little later.
function closeAfterAnswer(socket: Socket & { destroySoon?: () => void }) {
  // What Node.js calls after an answer with "Connection: close".
  socket.destroySoon = () => { socket.end(); };
  setTimeout(() => socket.destroy(), lingerMs).unref();
}

// A declared length above the limit is refused before anything else runs and returns false. A chunked body
// declares none, so its bytes are counted as they arrive; the parser of Node.js hands them in through push().
export function limitRequestBody(request: IncomingMessage, response: ServerResponse, limit: number): boolean {
  let refused = false;
  const refuse = () => {
    refused = true;
    console.warn(`Refused a request body over ${limit} bytes: ${request.method} ${request.url?.split('?', 1)[0]} from ${request.headers[clientAddressHeader]}`);
    // Nothing more reaches a handler. One that still waits for the body sees the request break off.
    request.push = () => true;
    closeAfterAnswer(request.socket);
    // Without a body, so that no untranslated text reaches the page.
    if (!response.headersSent) response.writeHead(413, { Connection: 'close', 'Content-Length': '0' }).end();
    else request.socket.end();
  };

  const declared = request.headers['content-length'];
  if (declared !== undefined) {
    // With a length the parser delivers exactly that many bytes, so there is nothing to count.
    if (Number(declared) <= limit) return true;
    refuse();
    return false;
  }

  let received = 0;
  const push = request.push.bind(request);
  request.push = (chunk: Buffer | null, encoding?: BufferEncoding) => {
    if (refused) return false;
    received += chunk?.length ?? 0;
    if (received > limit) {
      refuse();
      return false;
    }
    return push(chunk, encoding);
  };
  return true;
}

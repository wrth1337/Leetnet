// Enforces the size limit of a request body at the server entry: 413 and a closed connection.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { clientAddressHeader } from './client-address';

// A declared length above the limit is refused before anything else runs and returns false. A chunked body
// declares none, so its bytes are counted as they arrive; the parser of Node.js hands them in through push().
export function limitRequestBody(request: IncomingMessage, response: ServerResponse, limit: number): boolean {
  let refused = false;
  const refuse = () => {
    refused = true;
    console.warn(`Refused a request body over ${limit} bytes: ${request.method} ${request.url?.split('?', 1)[0]} from ${request.headers[clientAddressHeader]}`);
    // Without a body, so that no untranslated text reaches the page.
    if (!response.headersSent) response.writeHead(413, { Connection: 'close', 'Content-Length': '0' }).end();
    // The rest of the body is never read. A handler that still waits for it sees the request break off.
    if (response.writableFinished) request.socket.destroy();
    else response.once('finish', () => request.socket.destroy());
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

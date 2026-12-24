// How large a request body may be. The server checks this before Next.js reads anything, because route handlers
// hold a whole body in memory before they know who sends it.

import { maximumPageImageBytes } from './page-images.ts';

// Login and language forms carry a handful of short fields.
export const smallBodyBytes = 64 * 1024;
// Every other form and JSON body; the CSV import with its 200 000 characters stays well below.
export const defaultBodyBytes = 1024 * 1024;

// The logo itself may be 1 MiB; the form around it needs a little more.
const logoBodyBytes = defaultBodyBytes + 64 * 1024;

// A page image may be 10 MiB, again plus the form around it.
const pageImageBodyBytes = maximumPageImageBytes + 64 * 1024;

const smallBodyPaths = new Set(['/login', '/language']);
const uploadChunkPath = /^\/files\/uploads\/[^/]+$/;

export function requestBodyLimit({ method, url }: { method: string; url: string }, chunkBytes: number) {
  const [pathname = ''] = url.split('?', 1);
  if (method === 'PATCH' && uploadChunkPath.test(pathname)) return chunkBytes;
  if (pathname === '/admin/api/party-logo') return logoBodyBytes;
  if (method === 'POST' && pathname === '/pages/images') return pageImageBodyBytes;
  return smallBodyPaths.has(pathname) ? smallBodyBytes : defaultBodyBytes;
}

// How large a request body may be. The server checks this before Next.js reads anything, because route handlers
// hold a whole body in memory before they know who sends it.

// Login and language forms carry a handful of short fields.
export const smallBodyBytes = 64 * 1024;
// Every other form and JSON body; the CSV import with its 200 000 characters stays well below.
export const defaultBodyBytes = 1024 * 1024;

const smallBodyPaths = new Set(['/login', '/language']);
const uploadChunkPath = /^\/files\/uploads\/[^/]+$/;

export function requestBodyLimit({ method, url }: { method: string; url: string }, chunkBytes: number) {
  const [pathname = ''] = url.split('?', 1);
  if (method === 'PATCH' && uploadChunkPath.test(pathname)) return chunkBytes;
  return smallBodyPaths.has(pathname) ? smallBodyBytes : defaultBodyBytes;
}

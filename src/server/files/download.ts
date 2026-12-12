// Downloads, served by the server entry before Next.js: streamed from disk with constant memory, resumable
// with Range requests. Every request checks the current grants. Large files take one of the account's places and
// share the bandwidth. Whatever is not a download or a refused place goes on to Next.js, which shows the login
// or the status page of /files/[id].
import 'server-only';
import { open } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { parseByteRange } from '@/domain/byte-range';
import { attachmentDisposition } from '@/domain/content-disposition';
import { isFreeDownload, tooManyDownloadsMessage } from '@/domain/download-control';
import { chosenLanguageCookie, resolveLanguage, type Language } from '@/domain/i18n/languages';
import { textsFor } from '@/domain/i18n/texts';
import { isEntityId } from '@/domain/entity-id';
import { canAccessCategory } from '@/domain/file-permissions';
import { readSession, readSessionAccounts, readSessionCookie, readTokenHash } from '../accounts/sessions';
import { getDatabasePool } from '../database';
import { fileActor, selectGrantsOf, type CategoryGrants } from './access';
import { readDownloadLimits } from './download-limits';
import { openDownloads, trackDownload, type TrackedDownload } from './running-downloads';
import { contentPath } from './storage';
import { isFeatureEnabled } from '../features';

type Actor = Parameters<typeof fileActor>[0];

type StoredFile = { name: string; storageKey: string; size: string; mimeType: string; sha256: Buffer; uploadedAt: Date };

// null: no such file, or the account may not download it.
export async function findDownload(actor: Actor, id: string) {
  if (!isEntityId(id)) return null;
  const { rows: [file] } = await getDatabasePool().query<StoredFile & { grants: CategoryGrants }>(
    `SELECT f.name, f.storage_key AS "storageKey", f.size_bytes AS size, f.mime_type AS "mimeType", f.sha256,
            f.uploaded_at AS "uploadedAt", ${selectGrantsOf('f.category_id')} AS grants
     FROM files f WHERE f.id = $1`,
    [id],
  );
  return file && canDownload(actor, file.grants) ? file : null;
}

const canDownload = (actor: Actor, grants: CategoryGrants) => canAccessCategory(fileActor(actor), grants, 'download');

// Ends the downloads their account may no longer run: after a grant, a membership or the category of a file
// changed. Call it after the commit. Like the chat connections it is best effort: a failure is logged and never
// fails the use case.
export async function recheckDownloads() {
  const open = openDownloads();
  if (open.length === 0) return;
  try {
    // One that has not answered yet simply looks again.
    for (const download of open) if (!download.started) download.end();
    const started = open.filter((download) => download.started);
    const filesOn = await isFeatureEnabled('files');
    const accounts = await readSessionAccounts(started.map((download) => download.token));
    const { rows } = await getDatabasePool().query<{ id: string; grants: CategoryGrants }>(
      `SELECT f.id::text AS id, ${selectGrantsOf('f.category_id')} AS grants FROM files f WHERE f.id = ANY($1::bigint[])`,
      [started.map((download) => download.fileId)],
    );
    const grants = new Map(rows.map((file) => [file.id, file.grants]));
    for (const download of started) {
      const account = accounts.get(download.token);
      const fileGrants = grants.get(download.fileId);
      if (!filesOn || !account || !fileGrants || !canDownload(account, fileGrants)) download.end();
    }
  } catch (error) {
    console.error('Could not check the running downloads again:', error);
  }
}

// false: nothing was sent and the request belongs to Next.js.
export async function serveDownload(request: IncomingMessage, response: ServerResponse): Promise<boolean> {
  const { method } = request;
  if (method !== 'GET' && method !== 'HEAD') return false;
  const id = /^\/files\/(\d+)(?:\?|$)/.exec(request.url ?? '')?.[1];
  if (!id) return false;

  const token = readSessionCookie(request.headers.cookie);
  const tokenHash = readTokenHash(token);
  if (!token || !tokenHash) return false;

  const download = trackDownload({ fileId: id, token, tokenHash }, response);
  try {
    return await sendFile(request, response, id, token, download);
  } finally {
    download.done();
  }
}

// null: the request belongs to Next.js.
async function prepare(id: string, token: string) {
  // Switched off, the address belongs to the page that says so.
  if (!await isFeatureEnabled('files')) return null;
  const account = await readSession(token);
  const file = account && await findDownload(account, id);
  if (!file) return null;
  const limits = await readDownloadLimits();
  const content = await open(contentPath(file.storageKey));
  try {
    if ((await content.stat()).size !== Number(file.size)) throw new Error(`The content of file ${id} has the wrong size.`);
  } catch (error) {
    await content.close();
    throw error;
  }
  return { account, file, limits, content };
}

// The language of a request outside Next.js: the account's choice, then the cookie, then the browser.
function languageOf(request: IncomingMessage, account?: { language: Language | null }) {
  const cookies = request.headers.cookie?.split(';').map((part) => part.trim().split('='));
  const cookie = chosenLanguageCookie((wanted) => cookies?.find(([name]) => name === wanted)?.[1]);
  return resolveLanguage({ account: account?.language, cookie, acceptLanguage: request.headers['accept-language'] });
}

// A refusal the client may repeat after a moment.
function refuseForNow(
  response: ServerResponse, status: 429 | 503, message: string, retryAfterSeconds: number,
) {
  response.writeHead(status, {
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(message), 'Retry-After': retryAfterSeconds,
  });
  response.end(message);
}

async function sendFile(
  request: IncomingMessage, response: ServerResponse, id: string, token: string, download: TrackedDownload,
) {
  const { method, headers } = request;
  let prepared;
  try {
    prepared = await download.lookUp(() => prepare(id, token), (outdated) => outdated.content.close());
  } catch (error) {
    console.error('Could not serve a download:', error);
    return false;
  }
  // A client that left meanwhile needs no answer from anyone.
  if (!prepared) return download.ended;
  // Next.js would say "not found", although the account may well have the file.
  if (prepared === 'changing') {
    refuseForNow(response, 503, textsFor(languageOf(request)).files.server.rightsChanging, 2);
    return true;
  }
  const { account, file, limits, content } = prepared;

  const size = Number(file.size);
  const etag = `"sha256-${file.sha256.toString('base64url')}"`;
  const lastModified = file.uploadedAt.toUTCString();
  const common = {
    ETag: etag,
    'Last-Modified': lastModified,
    // A copy may be kept, but every use asks again and is checked again.
    'Cache-Control': 'private, no-cache',
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; sandbox",
  };
  const unchanged = headers['if-none-match']?.split(',')
    .some((tag) => tag.trim() === '*' || tag.trim().replace(/^W\//, '') === etag);
  // A range of an older content must not be glued to the new one; Range only applies to GET.
  const condition = headers['if-range'];
  const range = method === 'GET' && (condition === undefined || condition === etag || condition === lastModified)
    ? parseByteRange(headers.range, size) : null;

  if (unchanged || range === 'unsatisfiable') {
    await content.close();
    if (unchanged) response.writeHead(304, common);
    else response.writeHead(416, { ...common, 'Content-Range': `bytes */${size}`, 'Content-Length': 0 });
    response.end();
    return true;
  }
  const { start, end } = range ?? { start: 0, end: size - 1 };
  const sends = method === 'GET' && size > 0;
  if (sends) {
    const started = download.start({
      accountId: account.id, nickname: account.nickname, fileName: file.name, totalBytes: end - start + 1,
      counted: !isFreeDownload(size, limits),
    }, limits);
    if (started === 'too-many') {
      await content.close();
      refuseForNow(response, 429, tooManyDownloadsMessage(languageOf(request, account), limits.maxPerAccount), 10);
      return true;
    }
  }
  response.writeHead(range ? 206 : 200, {
    ...common,
    'Content-Type': file.mimeType,
    'Content-Length': end - start + 1,
    'Content-Disposition': attachmentDisposition(file.name),
    ...(range && { 'Content-Range': `bytes ${start}-${end}/${size}` }),
  });
  if (!sends) {
    await content.close();
    response.end();
    return true;
  }
  // The stream closes the file, also when the client goes away.
  await pipeline(
    content.createReadStream({ start, end, highWaterMark: 256 * 1024 }), (source) => download.pace(source), response,
  ).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error('A download broke off:', error);
  });
  return true;
}

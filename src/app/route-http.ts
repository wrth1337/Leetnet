// The shared frame of the route handlers: own origin, a signed-in account and one shape for failures.
// A route returns `failure(...)`; this module turns it into JSON for the UI's requests or, for a form
// that was sent without JavaScript, into a redirect back to the page with a message.
import type { NextRequest } from 'next/server';
import { currentAccount, isSameOrigin, redirectAfterPost } from '@/app/auth-http';
import { formFailureLocation } from '@/domain/form-failure';
import { loginLocation } from '@/domain/return-path';

export type SessionAccount = NonNullable<Awaited<ReturnType<typeof currentAccount>>>;

export type Failure = { status: number; error: string; reason?: string };

export const failure = (status: number, error: string, reason?: string): Failure => ({ status, error, reason });

export const answer = (data: object, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

export const readForm = (request: NextRequest) => request.formData().catch(() => null);

// Requests that change state must come from a page of this app. A foreign one never gets a redirect.
export function rejectForeignOrigin(request: NextRequest) {
  if (request.method === 'GET' || request.method === 'HEAD' || isSameOrigin(request)) return null;
  return answer({ error: 'Ungültige Anfrage.' }, 403);
}

type Options = {
  // Server log line for unexpected errors.
  log: string;
  // Message for the user when something unexpected fails.
  failed?: string;
  // Page of a plain form, with optional anchor. Without it every failure is answered with JSON.
  back?: string;
};

export async function withSignedInAccount(
  request: NextRequest,
  { log, failed = 'Die Änderung konnte nicht gespeichert werden. Versuche es erneut.', back }: Options,
  work: (account: SessionAccount) => Promise<Response | Failure>,
): Promise<Response> {
  const foreign = rejectForeignOrigin(request);
  if (foreign) return foreign;

  // A browser asks for HTML when it navigates with a form; fetch() does not.
  const returnTo = request.headers.get('accept')?.includes('text/html') ? back : undefined;

  const account = await currentAccount();
  if (!account) {
    const unavailable = account === undefined;
    if (returnTo) return redirectAfterPost(loginLocation(unavailable ? 'unavailable' : 'required', returnTo));
    return unavailable
      ? answer({ error: 'Die Anmeldung ist gerade nicht verfügbar.' }, 503)
      : answer({ error: 'Bitte melde dich an.' }, 401);
  }

  let result: Response | Failure;
  try {
    result = await work(account);
  } catch (error) {
    console.error(log, error);
    result = failure(500, failed);
  }
  if (result instanceof Response) return result;
  if (returnTo) return redirectAfterPost(formFailureLocation(returnTo, result.status));
  return answer({ error: result.error, reason: result.reason }, result.status);
}

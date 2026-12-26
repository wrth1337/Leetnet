// The shared frame of the route handlers: own origin, a signed-in account, administration under /admin/api/ and one
// shape for failures.
// A route returns `failure(...)`; this module turns it into JSON for the UI's requests or, for a form
// that was sent without JavaScript, into a redirect back to the page with a message.
import type { NextRequest } from 'next/server';
import { currentAccount, isSameOrigin, redirectAfterPost } from '@/app/auth-http';
import { requestLanguage } from '@/app/language-http';
import { versionConflictReason, type VersionConflict } from '@/domain/edit-version';
import type { FeatureKey, FeaturePartKey } from '@/domain/features';
import { formFailureLocation } from '@/domain/form-failure';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { textsFor, type Texts } from '@/domain/i18n/texts';
import { loginLocation } from '@/domain/return-path';
import { isFeatureEnabled, isPartEnabled } from '@/server/features';
import { runInRequestScope } from '@/server/request-scope';

export type SessionAccount = NonNullable<Awaited<ReturnType<typeof currentAccount>>>;

export type Failure = { status: number; error: string; reason?: string };

export const failure = (status: number, error: string, reason?: string): Failure => ({ status, error, reason });

export const answer = (data: object, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

// The answer to a save of an outdated version, with what is stored now.
export const versionConflict = <Current>(error: string, conflict: VersionConflict<Current>) =>
  answer({ error, reason: versionConflictReason, ...conflict }, 409);

export const readForm = (request: NextRequest) => request.formData().catch(() => null);

// Requests that change state must come from a page of this app. A foreign one never gets a redirect.
export function rejectForeignOrigin(request: NextRequest) {
  if (request.method === 'GET' || request.method === 'HEAD' || isSameOrigin(request)) return null;
  return answer({ error: textsFor(requestLanguage(request)).common.invalidRequest }, 403);
}

type Options = {
  // Server log line for unexpected errors.
  log: string;
  // Message for the user when something unexpected fails, in the language of the request.
  failed?: string | ((texts: Texts) => string);
  // Page of a plain form, with optional anchor. Without it every failure is answered with JSON.
  back?: string;
  // The area, or the part connecting areas, the route belongs to. Switched off, it answers nothing else.
  feature?: FeatureKey;
  part?: FeaturePartKey;
};

// Settings the request reads, such as the switched-off areas, are read once for all of its steps.
export const withSignedInAccount = (
  request: NextRequest, options: Options, work: (account: SessionAccount, texts: Texts) => Promise<Response | Failure>,
): Promise<Response> => runInRequestScope(() => handleSignedIn(request, options, work));

async function handleSignedIn(
  request: NextRequest,
  { log, failed, back, feature, part }: Options,
  work: (account: SessionAccount, texts: Texts) => Promise<Response | Failure>,
): Promise<Response> {
  const foreign = rejectForeignOrigin(request);
  if (foreign) return foreign;

  // A browser asks for HTML when it navigates with a form; fetch() does not.
  const returnTo = request.headers.get('accept')?.includes('text/html') ? back : undefined;

  const account = await currentAccount();
  const texts = textsFor(requestLanguage(request, account));
  if (!account) {
    const unavailable = account === undefined;
    if (returnTo) return redirectAfterPost(loginLocation(unavailable ? 'unavailable' : 'required', returnTo));
    return unavailable
      ? answer({ error: texts.common.signInUnavailable }, 503)
      : answer({ error: texts.common.signInRequired }, 401);
  }

  // Decided here, before the handler reads anything: without the right nobody learns whether the input or the id
  // was valid. The use cases check the right again.
  const refused = request.nextUrl.pathname.startsWith('/admin/api/')
    && !canPerformGlobalAction(account, adminDashboardAction);

  let result: Response | Failure;
  try {
    if (refused) {
      result = failure(403, texts.admin.forbidden);
    } else {
      const off = (feature && !await isFeatureEnabled(feature)) || (part && !await isPartEnabled(part));
      result = off ? failure(403, texts.features.offMessage, 'feature-off') : await work(account, texts);
    }
  } catch (error) {
    console.error(log, error);
    result = failure(500, (typeof failed === 'function' ? failed(texts) : failed) ?? texts.common.changeFailed);
  }
  if (result instanceof Response) return result;
  if (returnTo) return redirectAfterPost(formFailureLocation(returnTo, result.status));
  return answer({ error: result.error, reason: result.reason }, result.status);
}

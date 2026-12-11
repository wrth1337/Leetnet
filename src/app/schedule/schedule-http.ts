// The form fields and answers shared by the routes of the programme.
import { failure } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import type { ScheduleInputProblem } from '@/domain/schedule';
import type { ScheduleRejection } from '@/server/schedule';

export const scheduleFields = (form: FormData | null) => ({
  title: form?.get('title'),
  startsAt: form?.get('startsAt'),
  endsAt: form?.get('endsAt'),
  location: form?.get('location'),
  description: form?.get('description'),
});

export function scheduleFailure(rejection: ScheduleRejection, texts: Texts) {
  const messages = texts.schedule.server;
  if (rejection === 'forbidden') return failure(403, messages.forbidden);
  if (rejection === 'not-found') return failure(404, messages.notFound);
  return failure(422, messages.problems[rejection.problem satisfies ScheduleInputProblem], rejection.problem);
}

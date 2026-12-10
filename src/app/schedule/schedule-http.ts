// The form fields and answers shared by the routes of the programme.
import { failure } from '@/app/route-http';
import type { ScheduleInputProblem } from '@/domain/schedule';
import type { ScheduleRejection } from '@/server/schedule';

export const scheduleFields = (form: FormData | null) => ({
  title: form?.get('title'),
  startsAt: form?.get('startsAt'),
  endsAt: form?.get('endsAt'),
  location: form?.get('location'),
  description: form?.get('description'),
});

const problems: Record<ScheduleInputProblem, string> = {
  title: 'Gib einen Titel mit höchstens 120 Zeichen ein.',
  start: 'Gib an, wann der Programmpunkt beginnt.',
  end: 'Das Ende ist keine gültige Uhrzeit.',
  'end-before-start': 'Das Ende darf nicht vor dem Beginn liegen.',
  location: 'Der Ort darf höchstens 80 Zeichen haben.',
  description: 'Die Beschreibung darf höchstens 2000 Zeichen haben.',
};

export function scheduleFailure(rejection: ScheduleRejection) {
  if (rejection === 'forbidden') return failure(403, 'Du darfst das Programm nicht ändern.');
  if (rejection === 'not-found') return failure(404, 'Diesen Programmpunkt gibt es nicht mehr.');
  return failure(422, problems[rejection.problem], rejection.problem);
}

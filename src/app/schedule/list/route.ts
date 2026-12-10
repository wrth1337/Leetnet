import type { NextRequest } from 'next/server';
import { answer, withSignedInAccount } from '@/app/route-http';
import { readSchedule } from '@/server/schedule';

// The programme as JSON, with the time of the server; the open view asks again after every change.
export async function GET(request: NextRequest) {
  const failed = 'Das Programm konnte nicht geladen werden.';
  return withSignedInAccount(request, { feature: 'schedule', log: 'Could not load the programme:', failed }, async (account) =>
    answer(await readSchedule(account)));
}

import type { NextRequest } from 'next/server';
import type { Texts } from '@/domain/i18n/texts';
import { answer, withSignedInAccount } from '@/app/route-http';
import { currentLanguage } from '@/app/language-http';
import { readSchedule } from '@/server/schedule';

// The programme as JSON, with the time of the server; the open view asks again after every change.
export async function GET(request: NextRequest) {
  const failed = (texts: Texts) => texts.schedule.server.loadFailed;
  return withSignedInAccount(request, { feature: 'schedule', log: 'Could not load the programme:', failed }, async (account) =>
    answer(await readSchedule(account, await currentLanguage())));
}

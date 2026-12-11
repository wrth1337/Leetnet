import type { NextRequest } from 'next/server';
import { scheduleFailure, scheduleFields } from '@/app/schedule/schedule-http';
import { answer, readForm, withSignedInAccount } from '@/app/route-http';
import { createScheduleItem } from '@/server/schedule';

export async function POST(request: NextRequest) {
  return withSignedInAccount(request, { feature: 'schedule', log: 'Could not create the schedule item:' }, async (account, texts) => {
    const result = await createScheduleItem(account, scheduleFields(await readForm(request)));
    if (result === 'forbidden' || result === 'not-found' || 'problem' in result) return scheduleFailure(result, texts);
    return answer(result, 201);
  });
}

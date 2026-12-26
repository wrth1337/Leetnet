import type { NextRequest } from 'next/server';
import { scheduleFailure, scheduleFields } from '@/app/schedule/schedule-http';
import { answer, failure, readForm, versionConflict, withSignedInAccount } from '@/app/route-http';
import { deleteScheduleItem, updateScheduleItem } from '@/server/schedule';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withSignedInAccount(request, { feature: 'schedule', log: 'Could not change the schedule item:' }, async (account, texts) => {
    const { id } = await params;
    const form = await readForm(request);
    const intent = form?.get('intent');
    if (intent !== 'update' && intent !== 'delete') return failure(400, texts.common.invalidRequest);

    const result = intent === 'delete'
      ? await deleteScheduleItem(account, id)
      : await updateScheduleItem(account, id, form?.get('version'), scheduleFields(form));
    if (result === 'version-missing') return failure(422, texts.schedule.server.versionMissing);
    if (typeof result === 'object' && 'outdated' in result) {
      return versionConflict(texts.schedule.server.versionConflict, result.outdated);
    }
    if (result === 'saved' || result === 'deleted') return answer({ result });
    return scheduleFailure(result, texts);
  });
}

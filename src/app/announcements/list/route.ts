import type { NextRequest } from 'next/server';
import { answer, failure, withSignedInAccount } from '@/app/route-http';
import { announcementsPerLoad, parseAnnouncementCursor } from '@/domain/announcements';
import { listActiveAnnouncements } from '@/server/announcements';
import type { Texts } from '@/domain/i18n/texts';
import { currentLanguage } from '@/app/language-http';

// The announcements of the overview as JSON; "load more" asks for the older ones with ?before=<cursor>.
export async function GET(request: NextRequest) {
  const failed = (texts: Texts) => texts.content.announcements.server.loadFailed;
  return withSignedInAccount(request, { feature: 'announcements', log: 'Could not load the announcements:', failed }, async (account, texts) => {
    const value = request.nextUrl.searchParams.get('before');
    const before = parseAnnouncementCursor(value);
    if (value !== null && !before) return failure(400, texts.common.invalidRequest);
    return answer(await listActiveAnnouncements(await currentLanguage(), account, announcementsPerLoad, before));
  });
}

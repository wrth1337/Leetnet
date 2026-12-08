import type { NextRequest } from 'next/server';
import { answer, failure, withSignedInAccount } from '@/app/route-http';
import { announcementsPerLoad, parseAnnouncementCursor } from '@/domain/announcements';
import { listActiveAnnouncements } from '@/server/announcements';

// The announcements of the overview as JSON; "Weitere laden" asks for the older ones with ?before=<cursor>.
export async function GET(request: NextRequest) {
  const failed = 'Die Ankündigungen konnten nicht geladen werden.';
  return withSignedInAccount(request, { log: 'Could not load the announcements:', failed }, async () => {
    const value = request.nextUrl.searchParams.get('before');
    const before = parseAnnouncementCursor(value);
    if (value !== null && !before) return failure(400, 'Ungültige Anfrage.');
    return answer(await listActiveAnnouncements(announcementsPerLoad, before));
  });
}

import type { NextRequest } from 'next/server';
import { redirectAfterPost } from '@/app/auth-http';
import { answer, failure, readForm, withSignedInAccount, type SessionAccount } from '@/app/route-http';
import { deletePage, movePage, setPageNavigation } from '@/server/pages';

// Three entries on one address: navigation toggle and reordering are plain forms that redirect back to the list,
// deleting is the confirmed dialog action and answers with JSON.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const options = { feature: 'pages' as const, log: 'Could not change the page:', back: '/admin/pages#admin-pages' };
  return withSignedInAccount(request, options, async (account) => {
    const { id } = await params;
    const form = await readForm(request);
    if (form?.get('intent') === 'delete') return deleteFromRequest(account, id);

    const navigation = form?.get('navigation');
    const move = form?.get('move');
    let result;
    if (move === 'up' || move === 'down') result = await movePage(account, id, move);
    else if (navigation === 'add' || navigation === 'remove') result = await setPageNavigation(account, id, navigation === 'add');
    else return failure(422, 'Ungültige Anfrage.');
    if (result === 'forbidden') return failure(403, 'Du hast keinen Zugriff auf die Verwaltung.');
    if (result === 'not-found') return failure(404, 'Die Seite existiert nicht.');
    if (result === 'subpage') return failure(422, 'Unterseiten erscheinen im Menü ihrer übergeordneten Seite.');
    if (result === 'not-sortable') return failure(422, 'Nur Menüeinträge und Unterseiten haben eine Reihenfolge.');
    const status = move === 'up' || move === 'down' ? 'order' : 'navigation';
    return redirectAfterPost(`/admin/pages?${status}=saved#admin-pages`);
  });
}

async function deleteFromRequest(account: SessionAccount, id: string) {
  const result = await deletePage(account, id);
  if (result === 'forbidden') return failure(403, 'Du hast keinen Zugriff auf die Verwaltung.');
  if (result === 'not-found') return failure(404, 'Diese Seite existiert nicht mehr. Lade die Ansicht neu.');
  return answer({ result });
}

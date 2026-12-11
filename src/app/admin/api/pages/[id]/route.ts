import type { NextRequest } from 'next/server';
import { redirectAfterPost } from '@/app/auth-http';
import { answer, failure, readForm, withSignedInAccount, type SessionAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import { deletePage, movePage, setPageNavigation } from '@/server/pages';

// Three entries on one address: navigation toggle and reordering are plain forms that redirect back to the list,
// deleting is the confirmed dialog action and answers with JSON.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const options = { feature: 'pages' as const, log: 'Could not change the page:', back: '/admin/pages#admin-pages' };
  return withSignedInAccount(request, options, async (account, texts) => {
    const messages = texts.adminContent.pages.server;
    const { id } = await params;
    const form = await readForm(request);
    if (form?.get('intent') === 'delete') return deleteFromRequest(account, id, texts);

    const navigation = form?.get('navigation');
    const move = form?.get('move');
    let result;
    if (move === 'up' || move === 'down') result = await movePage(account, id, move);
    else if (navigation === 'add' || navigation === 'remove') result = await setPageNavigation(account, id, navigation === 'add');
    else return failure(422, texts.common.invalidRequest);
    if (result === 'forbidden') return failure(403, texts.admin.forbidden);
    if (result === 'not-found') return failure(404, messages.notFound);
    if (result === 'subpage') return failure(422, messages.subpage);
    if (result === 'not-sortable') return failure(422, messages.notSortable);
    const status = move === 'up' || move === 'down' ? 'order' : 'navigation';
    return redirectAfterPost(`/admin/pages?${status}=saved#admin-pages`);
  });
}

async function deleteFromRequest(account: SessionAccount, id: string, texts: Texts) {
  const result = await deletePage(account, id);
  if (result === 'forbidden') return failure(403, texts.admin.forbidden);
  if (result === 'not-found') return failure(404, texts.adminContent.pages.server.gone);
  return answer({ result });
}

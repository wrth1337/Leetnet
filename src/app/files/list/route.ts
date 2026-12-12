import type { NextRequest } from 'next/server';
import { requestLanguage } from '@/app/language-http';
import { answer, failure, withSignedInAccount } from '@/app/route-http';
import { parseFileListQuery } from '@/domain/file-catalog';
import { listCatalogFiles } from '@/server/files/catalog';

// One page of the file list: /files/list?category=1 or ?q=patch, with sort, dir, limit and the mark `after` of the
// previous page. Unknown and invisible categories look the same.
export async function GET(request: NextRequest) {
  return withSignedInAccount(request, { feature: 'files', log: 'Could not load the file list:', failed: (texts) => texts.common.requestFailed },
    async (account, texts) => {
      const query = parseFileListQuery(request.nextUrl.searchParams);
      if (!query) return failure(400, texts.common.invalidRequest);
      const page = await listCatalogFiles(requestLanguage(request, account), account, query);
      if (page === 'unknown-category') return failure(404, texts.files.server.categoryUnknown);
      if (page === 'invalid-mark') return failure(400, texts.common.invalidRequest);
      return answer(page);
    });
}

'use client';

import { ButtonLink, IconLink } from '@/ui/components/button';
import { EmptyState } from '@/ui/components/empty-state';
import { ChevronRightIcon, ForwardIcon, PagesIcon, PlusIcon } from '@/ui/icons';
import { useTexts } from '@/ui/i18n/language-provider';
import { HomeSection } from './home-section';
import { AppLink } from '@/ui/components/app-link';

// The top-level pages of the navigation, in its order. `pages` null: loading failed.
export function PageSection({ pages, canCreate }: { pages: { id: string; title: string }[] | null; canCreate: boolean }) {
  const texts = useTexts().home.pages;
  const viewAll = useTexts().home.viewAll;
  return (
    <HomeSection id="home-pages" title={texts.title}
      actions={(
        <>
          <ButtonLink variant="ghost" size="sm" href="/pages/all" aria-label={texts.all}>{viewAll}<ForwardIcon /></ButtonLink>
          {canCreate && <IconLink size="sm" href="/pages/new" label={texts.compose}><PlusIcon /></IconLink>}
        </>
      )}
      failure={pages ? null : texts.loadFailed}>
      {pages?.length === 0 && <EmptyState compact>{texts.empty}</EmptyState>}
      {pages && pages.length > 0 && (
        <ul className="home-pages" aria-labelledby="home-pages">
          {pages.map((page) => (
            <li key={page.id}>
              <AppLink className="home-page-link" href={`/pages/${page.id}`}>
                <span className="home-tile" aria-hidden="true"><PagesIcon /></span>
                <span className="home-page-title">{page.title}</span>
                <ChevronRightIcon />
              </AppLink>
            </li>
          ))}
        </ul>
      )}
    </HomeSection>
  );
}

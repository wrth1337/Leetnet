import { FeatureOffPage, featureOffMetadata } from '@/app/feature-off';
import { isFeatureEnabled } from '@/server/features';
import type { Metadata } from 'next';
import { cache } from 'react';
import { headerUserOf } from '@/app/header-user';
import { notFound } from 'next/navigation';
import { currentAccount, requireAccount } from '@/app/auth-http';
import { notFoundTitle } from '@/app/status-titles';
import { canEditAnnouncement } from '@/domain/announcements';
import { acceptsComments, canDeleteComment } from '@/domain/comments';
import { parseFormFailure } from '@/domain/form-failure';
import { initialsOf } from '@/domain/initials';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { readAnnouncement } from '@/server/announcements';
import { readPollView } from '@/server/polls';
import { listComments } from '@/server/comments';
import { readPartyName } from '@/server/party-name';
import { listNavigationPages } from '@/server/pages';
import { formatDay, formatExactTime } from '@/domain/time-format';
import { CommentSection } from '@/ui/comments/comment-section';
import { IconButton, IconLink } from '@/ui/components/button';
import { EditIcon, HideIcon, ShowIcon } from '@/ui/icons';
import { Markdown } from '@/ui/markdown';
import { SiteShell } from '@/ui/components/site-shell';
import { MarkAnnouncementRead } from '@/ui/notifications/mark-announcement-read';
import { FormFailureNotice } from '@/ui/components/form-failure-notice';
import { Notice } from '@/ui/components/notice';
import { Avatar } from '@/ui/components/avatar';
import { Badge } from '@/ui/components/badge';
import { ViewHeader } from '@/ui/components/view-header';
import { PersonLink } from '@/ui/components/person-link';
import { PollVote } from '@/ui/announcements/poll-vote';
import { AnnouncementAudience } from '@/ui/announcements/announcement-audience';
import { currentLanguage, currentTexts } from '@/app/language-http';

const loadAnnouncement = cache(async (id: string) => {
  const account = await currentAccount();
  return account ? readAnnouncement(await currentLanguage(), account, id) : null;
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  if (!await isFeatureEnabled('announcements')) return featureOffMetadata();
  if (!await currentAccount()) return {};
  return { title: (await loadAnnouncement((await params).id))?.title ?? await notFoundTitle() };
}

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ withdrawal?: string | string[]; error?: string | string[] }> }) {
  if (!await isFeatureEnabled('announcements')) return <FeatureOffPage />;
  const account = await requireAccount();
  const { withdrawal, error } = await searchParams;
  const announcement = await loadAnnouncement((await params).id);
  if (!announcement) notFound();
  const showAdmin = canPerformGlobalAction(account, adminDashboardAction);
  const canEdit = canEditAnnouncement(account);
  const partyName = await readPartyName();
  const language = await currentLanguage();
  const texts = (await currentTexts()).content.announcements;
  const comments = await listComments(announcement.id).catch((error: unknown) => {
    console.error('Could not load the comments:', error);
    return null;
  });
  const poll = await isFeatureEnabled('polls') ? await readPollView(account, announcement.id) : null;
  return (
    <SiteShell page="announcements" user={headerUserOf(account)} partyName={partyName} navigation={await listNavigationPages(account)}>
      <main className="view" id="start" tabIndex={-1}>
        <MarkAnnouncementRead id={announcement.id} />
        <article className="view-article" aria-labelledby="content-title">
          <ViewHeader title={announcement.title} titleId="content-title"
            crumbs={[{ label: texts.title, href: '/announcements' }, { label: announcement.title }]}
            badge={<Badge tone={announcement.withdrawn ? 'warning' : 'success'}>{announcement.withdrawn ? texts.withdrawn : texts.active}</Badge>}
            action={canEdit && (
              <div className="content-toolbar-actions" role="group" aria-label={texts.toolbar}>
                <IconLink href={showAdmin ? `/admin/announcements/${announcement.id}/edit` : `/announcements/${announcement.id}/edit`}
                  label={texts.edit}><EditIcon /></IconLink>
                <form method="post" action={`/announcements/${announcement.id}/withdraw`}>
                  <input type="hidden" name="state" value={announcement.withdrawn ? 'restore' : 'withdraw'} />
                  <IconButton type="submit" label={announcement.withdrawn ? texts.restore : texts.withdraw}>
                    {announcement.withdrawn ? <ShowIcon /> : <HideIcon />}
                  </IconButton>
                </form>
              </div>
            )}>
            <div className="byline">
              <PersonLink id={announcement.authorId} avatarOnly>
                <Avatar id={announcement.authorId} size="sm">
                  {initialsOf(announcement.authorFirstName, announcement.authorLastName, announcement.authorName)}
                </Avatar>
              </PersonLink>
              <p className="content-meta">
                <PersonLink id={announcement.authorId}>{announcement.authorName}</PersonLink> · {texts.publishedOn}{' '}
                <time dateTime={announcement.createdAt.toISOString()}>{formatExactTime(language, announcement.createdAt)}</time>
              </p>
            </div>
            <AnnouncementAudience audience={announcement.audience} />
            {withdrawal === 'saved' && <Notice kind="success">{texts.saved}</Notice>}
            <FormFailureNotice code={parseFormFailure(error)} />
          </ViewHeader>
          <div className="content-body"><Markdown source={announcement.body} /></div>
          {poll && <PollVote announcementId={announcement.id} initial={poll} endsLabel={poll.endsAt ? formatExactTime(language, new Date(poll.endsAt)) : null} />}
        </article>
        <CommentSection announcementId={announcement.id} open={acceptsComments(announcement)} now={new Date().toISOString()}
          comments={comments && comments.map((comment) => ({
            id: comment.id,
            authorId: comment.authorId,
            authorName: comment.authorName,
            initials: initialsOf(comment.authorFirstName, comment.authorLastName, comment.authorName),
            body: comment.body,
            createdAt: comment.createdAt.toISOString(),
            exactTime: formatExactTime(language, comment.createdAt),
            day: formatDay(language, comment.createdAt),
            canDelete: canDeleteComment(account, comment),
          }))} />
      </main>
    </SiteShell>
  );
}

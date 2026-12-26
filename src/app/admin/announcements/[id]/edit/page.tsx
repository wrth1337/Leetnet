import { cache } from 'react';
import { currentLanguage } from '@/app/language-http';
import { notFound } from 'next/navigation';
import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { currentAccount } from '@/app/auth-http';
import { listGroupTags } from '@/server/groups';
import { readAnnouncementForEditor } from '@/server/announcements';
import { notFoundTitle } from '@/app/status-titles';
import { pollSectionForEditor } from '@/server/polls';
import { ContentEditor } from '@/ui/content-editor';
import { adminCrumbs } from '@/ui/admin/admin-views';

const loadAnnouncement = cache(async (id: string) => {
  const account = await currentAccount();
  return account ? readAnnouncementForEditor(account, id) : null;
});

export function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return adminMetadata(async (texts) => await loadAnnouncement((await params).id) ? texts.adminContent.announcements.editTitle : await notFoundTitle());
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const announcement = await loadAnnouncement((await params).id);
  if (!announcement) notFound();
  return (
    <AdminFrame current="announcements">
      <ContentEditor kind="announcement" content={{ id: announcement.id, title: announcement.title, body: announcement.body, version: announcement.version }}
        crumbs={adminCrumbs(await currentLanguage(), 'announcements')} cancelHref="/admin/announcements"
        readers={{ groups: await listGroupTags(await currentLanguage()), selected: announcement.audienceGroupIds }} poll={await pollSectionForEditor(announcement.id)} />
    </AdminFrame>
  );
}

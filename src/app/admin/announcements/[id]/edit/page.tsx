import { cache } from 'react';
import { notFound } from 'next/navigation';
import { AdminFrame } from '@/app/admin/admin-frame';
import { adminMetadata, requireAdmin } from '@/app/admin/require-admin';
import { readAnnouncementForEditor } from '@/server/announcements';
import { notFoundTitle } from '@/app/status-titles';
import { ContentEditor } from '@/ui/content-editor';
import { adminCrumbs } from '@/ui/admin/admin-header';

const loadAnnouncement = cache(readAnnouncementForEditor);

export function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return adminMetadata(async () => await loadAnnouncement((await params).id) ? 'Ankündigung bearbeiten' : notFoundTitle);
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const announcement = await loadAnnouncement((await params).id);
  if (!announcement) notFound();
  return (
    <AdminFrame current="announcements">
      <ContentEditor kind="announcement" content={announcement} crumbs={adminCrumbs('announcements')} cancelHref="/admin/announcements" />
    </AdminFrame>
  );
}

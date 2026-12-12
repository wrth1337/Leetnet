'use client';

// The dialogs and messages for single files. They sit above the table, which goes away when its last file does,
// and keep the file as it was when the dialog was opened.
import { lazyDialog } from '@/ui/components/lazy-dialog';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useState, type ReactNode } from 'react';
import type { CatalogFile } from '@/domain/file-catalog';
import { copyText } from '@/ui/components/clipboard';
import { useShowToast } from '@/ui/components/toast';
import { useTexts } from '@/ui/i18n/language-provider';
import { useFiles } from './files-context';

const DeleteFileDialog = lazyDialog(() => import('./file-dialogs').then((m) => m.DeleteFileDialog), (props) => props.file !== null);
const MoveFileDialog = lazyDialog(() => import('./file-dialogs').then((m) => m.MoveFileDialog), (props) => props.file !== null);
const RenameFileDialog = lazyDialog(() => import('./file-dialogs').then((m) => m.RenameFileDialog), (props) => props.file !== null);
const ShareFileDialog = lazyDialog(() => import('./share-file-dialog').then((m) => m.ShareFileDialog), (props) => props.file !== null);

type Dialog = 'share' | 'rename' | 'move' | 'delete';

type FileActions = {
  open: (dialog: Dialog, file: CatalogFile) => void;
  copyLink: (file: CatalogFile) => Promise<void>;
};

const FileActionsContext = createContext<FileActions>({ open: () => {}, copyLink: async () => {} });

export const useFileActions = () => useContext(FileActionsContext);

export function FileActionsProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { reload } = useFiles();
  const show = useShowToast();
  const t = useTexts().files.table;
  const [opened, setOpened] = useState<{ dialog: Dialog; file: CatalogFile } | null>(null);

  // The permanent address of the file, with the address the browser reached the app under.
  async function copyLink({ id }: CatalogFile) {
    const link = `${window.location.origin}/files/${id}`;
    if (await copyText(link)) show('success', t.linkCopied);
    else show('error', t.copyByHand(link));
  }

  const fileFor = (dialog: Dialog) => opened?.dialog === dialog ? opened.file : null;
  // The counts come with the page, the list is loaded by the table; both without waiting for the live connection.
  const onChanged = () => {
    router.refresh();
    reload();
  };
  const dialogProps = { onClose: () => setOpened(null), onChanged };
  return (
    <FileActionsContext value={{ open: (dialog, file) => setOpened({ dialog, file }), copyLink }}>
      {children}
      <ShareFileDialog file={fileFor('share')} onClose={() => setOpened(null)} />
      <RenameFileDialog file={fileFor('rename')} {...dialogProps} />
      <MoveFileDialog file={fileFor('move')} {...dialogProps} />
      <DeleteFileDialog file={fileFor('delete')} {...dialogProps} />
    </FileActionsContext>
  );
}

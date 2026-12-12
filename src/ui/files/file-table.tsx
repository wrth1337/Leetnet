'use client';

import { useState } from 'react';
import {
  filesPerView, sortFiles, toggledFileSort, type CatalogFile, type FileSort, type FileSortKey, type VisibleCategory,
} from '@/domain/file-catalog';
import { formatExactBytes, formatFileSize } from '@/domain/file-size';
import type { Texts } from '@/domain/i18n/texts';
import { formatChatListTime } from '@/domain/time-format';
import { Button } from '@/ui/components/button';
import { RowMenu } from '@/ui/components/row-menu';
import { Select } from '@/ui/components/select';
import { useNow } from '@/ui/components/use-now';
import { ChatIcon, DownloadIcon, EditIcon, FileIcon, FilesIcon, LinkIcon, TrashIcon } from '@/ui/icons';
import { usePart } from '@/ui/features';
import { useFileActions } from './file-actions';
import { categoryAddress, useFiles } from './files-context';
import { ReportOpening } from './report-opening';
import { AppLink } from '@/ui/components/app-link';
import { PersonLink } from '@/ui/components/person-link';
import { useDownload } from './use-download';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

const columns: { key: FileSortKey; className: string }[] = [
  { key: 'name', className: 'files-name' },
  { key: 'size', className: 'files-size' },
  { key: 'uploader', className: 'files-uploader' },
  { key: 'uploadedAt', className: 'files-time' },
];

// Narrow screens have no column heads; they choose the order from a list.
const sortChoices: { value: `${FileSortKey}:${FileSort['direction']}`; label: keyof Texts['files']['table']['sortChoices'] }[] = [
  { value: 'uploadedAt:desc', label: 'newest' },
  { value: 'uploadedAt:asc', label: 'oldest' },
  { value: 'name:asc', label: 'nameAsc' },
  { value: 'name:desc', label: 'nameDesc' },
  { value: 'size:desc', label: 'largest' },
  { value: 'size:asc', label: 'smallest' },
  { value: 'uploader:asc', label: 'uploaderAsc' },
  { value: 'uploader:desc', label: 'uploaderDesc' },
];

function Thumbnail({ file }: { file: CatalogFile }) {
  const [failed, setFailed] = useState(false);
  if (!file.preview || failed) return <FileIcon />;
  // The file's own address: it checks the current grants like every download.
  return <img className="files-thumbnail" src={`/files/${file.id}`} alt="" loading="lazy" onError={() => setFailed(true)} />;
}

// The files of one category or, with `categories`, search results naming the category of each. On narrow screens
// every row is a short list entry. The first `filesPerView` rows show; the caller gives another `key` for another list,
// which starts over.
export function FileTable({ caption, files, categories }: {
  caption: string;
  files: readonly CatalogFile[];
  categories?: readonly VisibleCategory[];
}) {
  const language = useLanguage();
  const t = useTexts().files.table;
  const now = useNow();
  const { sort, setSort, isAdmin } = useFiles();
  const actions = useFileActions();
  const canShare = usePart('file-cards');
  const download = useDownload();
  const categoryName = (id: string) => categories?.find((category) => category.id === id)?.name;
  const [shown, setShown] = useState(filesPerView);
  const sorted = sortFiles(files, sort);

  return (
    <>
      <div className="files-sort">
        <Select id="files-sort" label={t.sortBy} options={sortChoices.map(({ value, label }) => ({ value, label: t.sortChoices[label] }))} value={`${sort.key}:${sort.direction}`}
          onChange={(value) => {
            const [key, direction] = value.split(':') as [FileSortKey, FileSort['direction']];
            setSort({ key, direction });
            setShown(filesPerView);
          }} />
      </div>
      <table className="data-table files-table">
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            {columns.map(({ key, className }) => (
              <th key={key} scope="col" className={className}
                aria-sort={sort.key === key ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined}>
                <button type="button" className="sort-button" onClick={() => {
                  setSort(toggledFileSort(sort, key));
                  setShown(filesPerView);
                }}>
                  {t.columns[key]}
                  <span aria-hidden="true">{sort.key === key ? (sort.direction === 'asc' ? ' ▲' : ' ▼') : ''}</span>
                </button>
              </th>
            ))}
            {categories && <th scope="col">{t.columns.category}</th>}
            <th scope="col"><span className="visually-hidden">{t.columns.actions}</span></th>
          </tr>
        </thead>
        <tbody>
          {sorted.slice(0, shown).map((file) => (
            <tr key={file.id}>
              <th scope="row" className="files-name">
                <span className="files-name-content">
                  <Thumbnail file={file} />
                  <span>{file.name}</span>
                </span>
              </th>
              <td className="files-size" title={formatExactBytes(language, file.sizeBytes)}>{formatFileSize(language, file.sizeBytes)}</td>
              <td className="files-uploader"><PersonLink id={file.uploaderId}>{file.uploader}</PersonLink></td>
              <td className="files-time">
                <time dateTime={file.uploadedAt} title={file.uploadedAtExact}>{formatChatListTime(language, new Date(file.uploadedAt), now)}</time>
              </td>
              {categories && (
                <td className="files-in-category">
                  <AppLink href={categoryAddress(file.categoryId)}>
                    <ReportOpening id={file.categoryId} />
                    {categoryName(file.categoryId)}
                  </AppLink>
                </td>
              )}
              <td className="files-actions">
                <RowMenu name={file.name}>
                  {/* A plain link: a refused download shows the status page instead of saving it. */}
                  <li><a href={`/files/${file.id}`} onClick={download}><DownloadIcon />{t.download}</a></li>
                  <li><button type="button" onClick={() => void actions.copyLink(file)}><LinkIcon />{t.copyLink}</button></li>
                  {canShare && <li><button type="button" onClick={() => actions.open('share', file)}><ChatIcon />{t.share}</button></li>}
                  {file.mayChange && <li><button type="button" onClick={() => actions.open('rename', file)}><EditIcon />{t.rename}</button></li>}
                  {isAdmin && <li><button type="button" onClick={() => actions.open('move', file)}><FilesIcon />{t.move}</button></li>}
                  {file.mayChange && (
                    <li>
                      <button type="button" className="menu-danger" onClick={() => actions.open('delete', file)}><TrashIcon />{t.delete}</button>
                    </li>
                  )}
                </RowMenu>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {sorted.length > shown && (
        <div className="files-more">
          <Button type="button" onClick={() => setShown(shown + filesPerView)}>
            {t.showMore(Math.min(filesPerView, sorted.length - shown), sorted.length - shown)}
          </Button>
        </div>
      )}
    </>
  );
}

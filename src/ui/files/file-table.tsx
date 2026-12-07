'use client';

import { useState } from 'react';
import {
  sortFiles, toggledFileSort, type CatalogFile, type FileSort, type FileSortKey, type VisibleCategory,
} from '@/domain/file-catalog';
import { formatExactBytes, formatFileSize } from '@/domain/file-size';
import { formatChatListTime } from '@/domain/time-format';
import { RowMenu } from '@/ui/components/row-menu';
import { Select } from '@/ui/components/select';
import { useNow } from '@/ui/components/use-now';
import { ChatIcon, DownloadIcon, EditIcon, FileIcon, FilesIcon, LinkIcon, TrashIcon } from '@/ui/icons';
import { useFileActions } from './file-actions';
import { categoryAddress, useFiles } from './files-context';
import { ReportOpening } from './report-opening';
import { AppLink } from '@/ui/components/app-link';
import { PersonLink } from '@/ui/components/person-link';
import { useDownload } from './use-download';

const columns: { key: FileSortKey; label: string; className: string }[] = [
  { key: 'name', label: 'Name', className: 'files-name' },
  { key: 'size', label: 'Größe', className: 'files-size' },
  { key: 'uploader', label: 'Hochgeladen von', className: 'files-uploader' },
  { key: 'uploadedAt', label: 'Hochgeladen am', className: 'files-time' },
];

// Narrow screens have no column heads; they choose the order from a list.
const sortChoices: { value: `${FileSortKey}:${FileSort['direction']}`; label: string }[] = [
  { value: 'uploadedAt:desc', label: 'Neueste zuerst' },
  { value: 'uploadedAt:asc', label: 'Älteste zuerst' },
  { value: 'name:asc', label: 'Name (A–Z)' },
  { value: 'name:desc', label: 'Name (Z–A)' },
  { value: 'size:desc', label: 'Größte zuerst' },
  { value: 'size:asc', label: 'Kleinste zuerst' },
  { value: 'uploader:asc', label: 'Hochgeladen von (A–Z)' },
  { value: 'uploader:desc', label: 'Hochgeladen von (Z–A)' },
];

function Thumbnail({ file }: { file: CatalogFile }) {
  const [failed, setFailed] = useState(false);
  if (!file.preview || failed) return <FileIcon />;
  // The file's own address: it checks the current grants like every download.
  return <img className="files-thumbnail" src={`/files/${file.id}`} alt="" loading="lazy" onError={() => setFailed(true)} />;
}

// The files of one category or, with `categories`, search results naming the category of each. On narrow screens
// every row is a short list entry.
export function FileTable({ caption, files, categories }: {
  caption: string;
  files: readonly CatalogFile[];
  categories?: readonly VisibleCategory[];
}) {
  const now = useNow();
  const { sort, setSort, isAdmin } = useFiles();
  const actions = useFileActions();
  const download = useDownload();
  const categoryName = (id: string) => categories?.find((category) => category.id === id)?.name;

  return (
    <>
      <div className="files-sort">
        <Select id="files-sort" label="Sortieren nach" options={sortChoices} value={`${sort.key}:${sort.direction}`}
          onChange={(value) => {
            const [key, direction] = value.split(':') as [FileSortKey, FileSort['direction']];
            setSort({ key, direction });
          }} />
      </div>
      <table className="data-table files-table">
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            {columns.map(({ key, label, className }) => (
              <th key={key} scope="col" className={className}
                aria-sort={sort.key === key ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined}>
                <button type="button" className="sort-button" onClick={() => setSort(toggledFileSort(sort, key))}>
                  {label}
                  <span aria-hidden="true">{sort.key === key ? (sort.direction === 'asc' ? ' ▲' : ' ▼') : ''}</span>
                </button>
              </th>
            ))}
            {categories && <th scope="col">Kategorie</th>}
            <th scope="col"><span className="visually-hidden">Aktionen</span></th>
          </tr>
        </thead>
        <tbody>
          {sortFiles(files, sort).map((file) => (
            <tr key={file.id}>
              <th scope="row" className="files-name">
                <span className="files-name-content">
                  <Thumbnail file={file} />
                  <span>{file.name}</span>
                </span>
              </th>
              <td className="files-size" title={formatExactBytes(file.sizeBytes)}>{formatFileSize(file.sizeBytes)}</td>
              <td className="files-uploader"><PersonLink id={file.uploaderId}>{file.uploader}</PersonLink></td>
              <td className="files-time">
                <time dateTime={file.uploadedAt} title={file.uploadedAtExact}>{formatChatListTime(new Date(file.uploadedAt), now)}</time>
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
                  <li><a href={`/files/${file.id}`} onClick={download}><DownloadIcon />Herunterladen</a></li>
                  <li><button type="button" onClick={() => void actions.copyLink(file)}><LinkIcon />Link kopieren</button></li>
                  <li><button type="button" onClick={() => actions.open('share', file)}><ChatIcon />Im Chat teilen</button></li>
                  {file.mayChange && <li><button type="button" onClick={() => actions.open('rename', file)}><EditIcon />Umbenennen</button></li>}
                  {isAdmin && <li><button type="button" onClick={() => actions.open('move', file)}><FilesIcon />Verschieben</button></li>}
                  {file.mayChange && (
                    <li>
                      <button type="button" className="menu-danger" onClick={() => actions.open('delete', file)}><TrashIcon />Löschen</button>
                    </li>
                  )}
                </RowMenu>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

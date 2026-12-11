import type { FileCard } from '@/domain/file-links';
import { formatFileSize } from '@/domain/file-size';
import { IconLink } from '@/ui/components/button';
import { useDownload } from '@/ui/files/use-download';
import { DownloadIcon, FileIcon } from '@/ui/icons';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

// A file link in a message. Every state has the same height, so loading does not move the history.
export function FileCardView({ id, card, failed }: { id: string; card: FileCard | undefined; failed: boolean }) {
  const language = useLanguage();
  const texts = useTexts().chat.fileCard;
  const download = useDownload();
  const notice = card?.state === 'forbidden' ? texts.forbidden
    : card?.state === 'missing' ? texts.missing
      : card ? null
        : failed ? texts.failed : texts.loading;
  return (
    <div className="chat-file" data-file-id={id}>
      <span className="chat-file-icon"><FileIcon /></span>
      {card?.state === 'available'
        ? (
          <>
            <span className="chat-file-text">
              <span className="chat-file-name" title={card.name}>{card.name}</span>
              <span className="chat-file-meta" title={card.category}>{formatFileSize(language, card.sizeBytes)} · {card.category}</span>
            </span>
            {/* A plain link: a download refused meanwhile shows the status page. */}
            <IconLink label={texts.download} aria-label={texts.downloadNamed(card.name)} size="sm" href={`/files/${id}`} fullLoad onClick={download}>
              <DownloadIcon />
            </IconLink>
          </>
        )
        : <span className="chat-file-text chat-file-notice">{notice}</span>}
    </div>
  );
}

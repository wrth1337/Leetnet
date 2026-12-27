// How the upload routes answer: one status and message per reason an upload use case turns a request down.
import { answer, failure } from '@/app/route-http';
import { formatFileSize } from '@/domain/file-size';
import type { Language } from '@/domain/i18n/languages';
import type { Texts } from '@/domain/i18n/texts';
import type { UploadRejection } from '@/server/files/uploads';

export const uploadOptions = ({ log }: { log: string }) => ({ log, feature: 'files' as const, failed: (texts: Texts) => texts.files.server.transferFailed });

export function uploadRejected(language: Language, texts: Texts, rejection: UploadRejection, notFound = texts.files.server.uploadGone) {
  const { rejected } = rejection;
  const messages = texts.files.server;
  const size = (bytes: number) => formatFileSize(language, bytes);
  switch (rejection.rejected) {
    case 'not-found': return failure(404, notFound, rejected);
    case 'category-gone': return failure(404, messages.categoryGone, rejected);
    case 'no-upload-right': return failure(403, messages.noUploadRight(rejection.categoryName), rejected);
    case 'storage-full': return failure(507, messages.storageFull(size(rejection.neededBytes), size(rejection.freeBytes)), rejected);
    case 'file-too-large': return failure(413, messages.fileTooLarge(size(rejection.neededBytes), size(rejection.maxBytes)), rejected);
    case 'too-many-uploads':
      return failure(409, rejection.maxOpen === 1 ? messages.tooManyUploads.one : messages.tooManyUploads.other(rejection.maxOpen), rejected);
    case 'upload-share':
      return failure(409, messages.uploadShare(size(rejection.pendingBytes), size(rejection.limitBytes)), rejected);
    case 'invalid': return failure(422, messages.uploadInvalid, rejected);
    case 'busy': return failure(409, messages.uploadBusy, rejected);
    case 'incomplete': return failure(409, messages.uploadIncomplete, rejected);
    case 'interrupted': return failure(400, messages.chunkIncomplete, rejected);
    // The client continues from here.
    case 'wrong-offset': return answer({ error: messages.wrongOffset, reason: rejected, receivedBytes: rejection.receivedBytes }, 409);
  }
}

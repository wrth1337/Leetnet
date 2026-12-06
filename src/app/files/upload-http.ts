// How the upload routes answer: one status and message per reason an upload use case turns a request down.
import { answer, failure } from '@/app/route-http';
import { formatFileSize } from '@/domain/file-size';
import type { UploadRejection } from '@/server/files/uploads';

export const uploadOptions = (log: string) => ({ log, failed: 'Die Übertragung ist fehlgeschlagen. Versuche es erneut.' });

export function uploadRejected(rejection: UploadRejection, notFound = 'Diesen Upload gibt es nicht mehr. Er wurde abgebrochen oder ist abgelaufen.') {
  const { rejected } = rejection;
  switch (rejection.rejected) {
    case 'not-found': return failure(404, notFound, rejected);
    case 'category-gone': return failure(404, 'Die Kategorie gibt es nicht mehr.', rejected);
    case 'no-upload-right': return failure(403, `Kein Uploadrecht für „${rejection.categoryName}“.`, rejected);
    case 'storage-full':
      return failure(507, `Nicht genug Speicher: ${formatFileSize(rejection.neededBytes)} nötig, ${formatFileSize(rejection.freeBytes)} frei.`, rejected);
    case 'too-many-uploads':
      return failure(409, `Du hast schon ${rejection.maxOpen === 1 ? 'einen offenen Upload' : `${rejection.maxOpen} offene Uploads`}. Setze einen fort oder brich ihn ab, bevor du einen weiteren beginnst.`, rejected);
    case 'upload-share':
      return failure(409, `Deine offenen Uploads reservieren schon ${formatFileSize(rejection.pendingBytes)}; mit dieser Datei wäre es mehr als dein Anteil von ${formatFileSize(rejection.limitBytes)}. Schließe zuerst einen Upload ab oder brich ihn ab.`, rejected);
    case 'invalid': return failure(422, 'Die Angaben zum Upload sind ungültig.', rejected);
    case 'busy': return failure(409, 'Für diesen Upload läuft bereits eine Übertragung.', rejected);
    case 'incomplete': return failure(409, 'Der Upload ist noch nicht vollständig.', rejected);
    case 'interrupted': return failure(400, 'Der Abschnitt kam nicht vollständig an.', rejected);
    // The client continues from here.
    case 'wrong-offset':
      return answer({ error: 'Der Upload steht an einer anderen Stelle.', reason: rejected, receivedBytes: rejection.receivedBytes }, 409);
  }
}

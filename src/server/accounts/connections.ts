// What ends with a session or an account: its live connections and its running downloads.
// Call these only after the change was committed.
import 'server-only';
import { endAccountDownloads, endSessionDownloads } from '../files/running-downloads';
import { closeAccount, closeOtherSessions, closeSession } from '../realtime/hub';

export function endSession(tokenHash: Buffer) {
  closeSession(tokenHash);
  endSessionDownloads(tokenHash);
}

export function endAccount(accountId: string) {
  closeAccount(accountId);
  endAccountDownloads(accountId);
}

export function endOtherSessions(accountId: string, keepTokenHash: Buffer) {
  closeOtherSessions(accountId, keepTokenHash);
  endAccountDownloads(accountId, keepTokenHash);
}

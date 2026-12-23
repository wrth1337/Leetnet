// What the parts of the demo data share: the accounts to act as, the language and the time everything is relative to.
import type { Language } from '../../src/domain/i18n/languages';
import { toBerlinLocalInput } from '../../src/domain/schedule';

type Group = { id: string; isAdminGroup: boolean; grantedActions: string[]; joinedAt: string };

export type Actor = { id: string; active: true; readBaselineAt: string; groups: Group[] };

export type DemoContext = {
  language: Language;
  now: Date;
  admin: Actor;
  participantGroupId: string;
  // By nickname; the built-in account is 'Admin'.
  actor: (nickname: string) => Actor;
  t: (de: string, en: string) => string;
  ago: (minutes: number) => Date;
  localInput: (minutesAgo: number) => string;
};

export const localInputOf = (now: Date) => (minutesAgo: number) => toBerlinLocalInput(new Date(now.getTime() - minutesAgo * 60_000));

// The server functions answer a rejection with a word or a problem instead of throwing.
export function saved<Result>(result: Result): Exclude<Result, string | { problem: unknown } | { rejected: unknown }> {
  if (typeof result === 'string' && result !== 'saved') throw new Error(`Rejected: ${result}`);
  if (typeof result === 'object' && result !== null && ('problem' in result || 'rejected' in result)) {
    throw new Error(`Rejected: ${JSON.stringify(result)}`);
  }
  return result as Exclude<Result, string | { problem: unknown } | { rejected: unknown }>;
}

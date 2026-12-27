// The log of administrative actions: which actions it knows and how each reads. It is a technical log in English, so
// its sentences are no UI texts. Details are small facts, never passwords, message texts or page contents.

export type EventTarget = { id: string | number; name?: string };
type Named = { id: string | number; name: string };

// Quoted and escaped, so a name can neither break the line nor pass for a part of the sentence.
const quoted = (name: string) => JSON.stringify(name);
// How a target reads in a summary; the log view links that part of it.
export const labelled = ({ id, name }: EventTarget) => (name === undefined ? `#${id}` : `${quoted(name)} (#${id})`);

type Rename = { from: string; to: string };
const renamed = (target: string, { from, to }: Rename) => `Renamed ${target} from ${quoted(from)} to ${quoted(to)}`;

type Grant = { group: Named; access: string };
const granted = (target: string, { group, access }: Grant) =>
  `Set the access of group ${labelled(group)} to ${target} to ${quoted(access)}`;

// The part before the dot names the kind of the target. `target` reads like `account "Tobi" (#12)`.
const sentences = {
  'account.created': (target: string) => `Created ${target}`,
  'account.imported': (_target: string, { count, admins }: { count: number; admins: number }) =>
    `Imported ${count} accounts from a CSV file, ${admins} of them admins`,
  'account.name-changed': (target: string) => `Changed the first or last name of ${target}`,
  'account.seat-changed': (target: string) => `Changed the seat of ${target}`,
  'account.password-reset': (target: string) => `Reset the password of ${target}`,
  'account.disabled': (target: string) => `Disabled ${target}`,
  'account.enabled': (target: string) => `Enabled ${target}`,
  'account.deleted': (target: string) => `Deleted ${target}`,

  'group.created': (target: string) => `Created ${target}`,
  'group.renamed': renamed,
  'group.color-changed': (target: string, { from, to }: Rename) => `Changed the color of ${target} from ${from} to ${to}`,
  'group.deleted': (target: string, { members, withdrawnAnnouncements }: { members: number; withdrawnAnnouncements: number }) =>
    `Deleted ${target} with ${members} members, which withdrew ${withdrawnAnnouncements} announcements`,
  'group.member-added': (target: string, { account }: { account: Named }) => `Added account ${labelled(account)} to ${target}`,
  'group.member-removed': (target: string, { account }: { account: Named }) =>
    `Removed account ${labelled(account)} from ${target}`,
  'group.right-granted': (target: string, { right }: { right: string }) => `Granted ${right} to ${target}`,
  'group.right-revoked': (target: string, { right }: { right: string }) => `Revoked ${right} from ${target}`,

  'setting.feature-switched': (_target: string, { feature, enabled }: { feature: string; enabled: boolean }) =>
    `Switched the feature ${feature} ${enabled ? 'on' : 'off'}`,
  'setting.party-name-changed': (_target: string, { from, to }: Rename) =>
    `Changed the party name from ${quoted(from)} to ${quoted(to)}`,
  'setting.time-zone-changed': (_target: string, { from, to }: Rename) =>
    `Changed the time zone from ${quoted(from)} to ${quoted(to)}`,
  'setting.logo-changed': () => 'Uploaded a party logo',
  'setting.logo-removed': () => 'Removed the party logo',
  'setting.screen-changed': (
    _target: string, { hidden, seconds, pages }: { hidden: string[]; seconds: number; pages: number },
  ) => `Set the projector view to ${seconds} s per slide, ${pages} pages, hidden: ${hidden.join(', ') || 'nothing'}`,
  'setting.upload-limit-changed': (_target: string, { maxFileMb }: { maxFileMb: number }) =>
    maxFileMb === 0 ? 'Removed the size limit of uploads' : `Limited uploads to ${maxFileMb} MB per file`,
  'setting.download-limits-changed': (
    _target: string, { bandwidthMb, maxPerAccount, freeBelowMb }: { bandwidthMb: number; maxPerAccount: number; freeBelowMb: number },
  ) => `Set the download limits to ${bandwidthMb} MB/s, ${maxPerAccount} per account, free below ${freeBelowMb} MB`,

  'room.created': (target: string) => `Created ${target}`,
  'room.renamed': renamed,
  'room.access-changed': granted,
  'room.deleted': (target: string, { messages }: { messages: number }) => `Deleted ${target} with ${messages} messages`,
  'message.removed': (target: string, { sender, room }: { sender: Named; room: Named }) =>
    `Removed ${target} by account ${labelled(sender)} from room ${labelled(room)}`,

  'category.created': (target: string) => `Created ${target}`,
  'category.renamed': renamed,
  'category.access-changed': granted,
  'category.deleted': (target: string) => `Deleted ${target}`,
  'file.moved': (target: string, { from, to }: { from: Named; to: Named }) =>
    `Moved ${target} from category ${labelled(from)} to ${labelled(to)}`,
  'file.deleted': (target: string, { category }: { category: Named }) => `Deleted ${target} from category ${labelled(category)}`,

  'page.deleted': (target: string) => `Deleted ${target}`,
  'announcement.withdrawn': (target: string) => `Withdrew ${target}`,
  'announcement.restored': (target: string) => `Restored ${target}`,
  'announcement.deleted': (target: string) => `Deleted ${target}`,
  'comment.deleted': (target: string, { author, announcement }: { author: Named; announcement: Named }) =>
    `Deleted ${target} by account ${labelled(author)} on announcement ${labelled(announcement)}`,
  'schedule-item.deleted': (target: string) => `Deleted ${target}`,

  'tournament.result-corrected': (target: string, { matchId, from, to }: { matchId: string; from: string; to: string }) =>
    `Corrected match #${matchId} of ${target} from ${from} to ${to}`,
  'tournament.attempt-rejected': (target: string, { attemptId, entry }: { attemptId: string; entry: Named }) =>
    `Rejected the valid attempt #${attemptId} of entry ${labelled(entry)} in ${target}`,
  'tournament.entry-dropped-out': (target: string, { entry }: { entry: Named }) =>
    `Let entry ${labelled(entry)} drop out of ${target}`,
  'tournament.entry-reinstated': (target: string, { entry }: { entry: Named }) =>
    `Took entry ${labelled(entry)} back into ${target}`,
  'tournament.cancelled': (target: string) => `Cancelled ${target}`,
  'tournament.deleted': (target: string) => `Deleted ${target}`,
};

type AdminAction = keyof typeof sentences;

// The kinds the log can be filtered by. Backups and restores are written by their scripts and have no sentence here.
export const adminEventKinds: readonly string[] =
  [...new Set([...Object.keys(sentences).map((action) => action.slice(0, action.indexOf('.'))), 'backup'])];

type DetailsOf<Action extends AdminAction> = Parameters<(typeof sentences)[Action]> extends [string, infer Details]
  ? { details: Details } : { details?: undefined };
// Settings and an import have no single row as their target.
type TargetOf<Action extends AdminAction> = Action extends `setting.${string}` | 'account.imported'
  ? { target?: undefined } : { target: EventTarget };

export type AdminEvent = { [Action in AdminAction]: { action: Action } & DetailsOf<Action> & TargetOf<Action> }[AdminAction];

// What is stored about the event besides its actor.
export function describeAdminEvent({ action, target, details }: AdminEvent) {
  const kind = action.slice(0, action.indexOf('.'));
  const label = `${kind.replaceAll('-', ' ')}${target ? ` ${labelled(target)}` : ''}`;
  // The type of the event pairs every action with its details.
  const sentence = sentences[action] as (target: string, details: unknown) => string;
  return { targetKind: kind, summary: sentence(label, details), details: details ?? {} };
}

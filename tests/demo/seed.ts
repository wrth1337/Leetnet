// Fills an empty, initialized database with the demo party through the server functions of the app, so its rules and
// permissions apply. Used by `npm run dev` and by the documentation screenshots, never by the built app.
import type { PoolClient } from 'pg';
import { hashPassword, verifyPassword } from '../../src/server/accounts/password';
import { createAnnouncement } from '../../src/server/announcements';
import { insertParticipant } from '../../src/server/participants';
import { addComment } from '../../src/server/comments';
import { getDatabasePool, inTransaction } from '../../src/server/database';
import { prepareFileStorage } from '../../src/server/files/storage';
import { addGroupMember, createGroup, setGroupGrant } from '../../src/server/group-management';
import { createPage, setPageNavigation } from '../../src/server/pages';
import { castVote } from '../../src/server/polls';
import { saveScreenSettings } from '../../src/server/screen-settings';
import { screenParts } from '../../src/domain/screen';
import { savePageImage } from '../../src/server/page-images';
import { saveLogo } from '../../src/server/party-logo';
import { savePartyName } from '../../src/server/party-name';
import { createScheduleItem } from '../../src/server/schedule';
import { seedChats } from './chat';
import { localInputOf, saved, type Actor, type DemoContext } from './context';
import { seedFiles } from './files';
import type { Language } from '../../src/domain/i18n/languages';
import {
  demoAnnouncements, demoGroups, demoLogo, demoPages, demoParticipant, demoPartyName, demoPeople, demoSchedule, textsIn, type DemoGroup,
} from './party';
import { seedTournaments } from './tournaments';

// Empty means as the installation left it: the built-in Admin and its two groups, and no content.
async function isEmpty(): Promise<boolean> {
  const { rows: [row] } = await getDatabasePool().query<{ empty: boolean }>(
    `SELECT (SELECT count(*) FROM accounts) = 1 AND (SELECT count(*) FROM groups) = 2
       AND NOT EXISTS (SELECT 1 FROM pages) AND NOT EXISTS (SELECT 1 FROM announcements)
       AND NOT EXISTS (SELECT 1 FROM schedule_items) AND NOT EXISTS (SELECT 1 FROM chat_messages)
       AND NOT EXISTS (SELECT 1 FROM file_categories) AND NOT EXISTS (SELECT 1 FROM tournaments) AS empty`,
  );
  return row!.empty;
}

// Whether the demo accounts are there and still have this password.
export async function demoPasswordWorks(password: string): Promise<boolean> {
  const { rows: [account] } = await getDatabasePool().query<{ hash: string }>(
    'SELECT password_hash AS hash FROM accounts WHERE nickname = $1', [demoParticipant],
  );
  return account ? verifyPassword(password, account.hash) : false;
}

// `now` is what all times are relative to. Returns false, without a change, if the database has content.
export async function seedDemoData(options: { password: string; language: Language; now: Date }): Promise<boolean> {
  if (!await isEmpty()) return false;
  const { password, language, now } = options;
  const t = textsIn(language);
  const localInput = localInputOf(now);
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
  const database = getDatabasePool();
  // Everyone has been there for weeks, so what has just been written counts as new.
  const readBaseline = ago(20 * 24 * 60);

  const { rows: [installation] } = await database.query<{ admin: string; adminGroup: string; participantGroup: string }>(
    `SELECT initial_admin_id::text AS admin, admin_group_id::text AS "adminGroup",
       participant_group_id::text AS "participantGroup" FROM installation`,
  );
  const joinedAt = readBaseline.toISOString();
  const participants = { id: installation!.participantGroup, isAdminGroup: false, grantedActions: [], joinedAt };
  const account = (id: string, groups: Actor['groups']): Actor =>
    ({ id, active: true, readBaselineAt: readBaseline.toISOString(), groups: [participants, ...groups] });
  const admin = account(installation!.admin, [{ id: installation!.adminGroup, isAdminGroup: true, grantedActions: [], joinedAt }]);

  saved(await savePartyName(admin, demoPartyName));
  saved(await saveLogo(admin, new Blob([new Uint8Array(demoLogo)])));

  const groupIds = {} as Record<DemoGroup, string>;
  for (const [key, group] of Object.entries(demoGroups) as [DemoGroup, (typeof demoGroups)[DemoGroup]][]) {
    const { id } = saved(await createGroup(admin, group[language], group.color));
    groupIds[key] = id;
    for (const action of group.grants) saved(await setGroupGrant(admin, id, action, true));
  }

  // One hash for all: hashing is slow on purpose, and the password is the same.
  const passwordHash = await hashPassword(password);
  const actors = new Map<string, Actor>([['Admin', admin]]);
  for (const [nickname, firstName, lastName, seat, groups] of demoPeople) {
    const id = await inTransaction((client: PoolClient) => insertParticipant(client, { nickname, firstName, lastName, seat, passwordHash }));
    for (const group of groups) saved(await addGroupMember(admin, groupIds[group], id));
    actors.set(nickname, account(id, groups.map((group) =>
      ({ id: groupIds[group], isAdminGroup: false, grantedActions: demoGroups[group].grants, joinedAt }))));
  }
  const actor = (nickname: string) => actors.get(nickname)!;
  const audience = (groups?: DemoGroup[]) => groups && { mode: 'groups', groupIds: groups.map((group) => groupIds[group]) };

  await prepareFileStorage();
  const screenPageIds: string[] = [];
  for (const page of demoPages(t)) {
    let { body } = page;
    if (page.image) {
      // Uploaded before the page exists, as when writing a new one: creating the page attaches it.
      const { name, content, alternative, caption, size } = page.image;
      const { id } = saved(await savePageImage(admin, null, async () => new File([new Uint8Array(content)], name)));
      body += `\n\n![${alternative}](image:${id} "${caption}")${size ? `{${size}}` : ''}`;
    }
    const { id } = saved(await createPage(admin, page.title, body, undefined, audience(page.readers)));
    if (page.navigation) saved(await setPageNavigation(admin, id, true));
    // The first two can be read by everyone, so they can be shown on the projector.
    if (screenPageIds.length < 2) screenPageIds.push(id);
    for (const child of page.children ?? []) saved(await createPage(admin, child.title, child.body, id, audience(child.readers)));
  }

  for (const entry of demoAnnouncements(t)) {
    const { poll } = entry;
    const { id } = saved(await createAnnouncement(actor(entry.author), entry.title, entry.body, audience(entry.audience), poll && {
      remove: false,
      fields: {
        // A poll that is over is set back below, once the votes are in.
        question: poll.question, options: poll.options, multiple: poll.multiple ? 'on' : '',
        endsAt: localInput(-Math.max(poll.endsIn, 60)),
      },
    }));
    if (poll) {
      const { rows: options } = await database.query<{ id: string }>(
        'SELECT id::text AS id FROM announcement_poll_options WHERE announcement_id = $1 ORDER BY position', [id],
      );
      for (const [voter, ...positions] of poll.votes) {
        saved(await castVote(actor(voter), id, positions.map((position) => options[position]!.id)));
      }
      if (poll.endsIn < 0) await database.query('UPDATE announcement_polls SET ends_at = $2 WHERE announcement_id = $1', [id, ago(-poll.endsIn)]);
    }
    // The app always writes "now"; a party that has been running needs older entries.
    await database.query('UPDATE announcements SET created_at = $2, updated_at = $2 WHERE id = $1', [id, ago(entry.minutesAgo)]);
    for (const [author, text, minutes] of entry.comments ?? []) {
      const comment = saved(await addComment(actor(author), id, text));
      await database.query('UPDATE announcement_comments SET created_at = $2 WHERE id = $1', [comment.id, ago(minutes)]);
    }
  }

  for (const entry of demoSchedule(t)) {
    saved(await createScheduleItem(admin, {
      title: entry.title, location: entry.location, description: entry.description ?? '',
      startsAt: localInput(-entry.from),
      endsAt: entry.to === null ? '' : localInput(-entry.to),
    }));
  }

  await database.query('UPDATE accounts SET read_baseline_at = $1', [readBaseline]);
  await database.query('UPDATE group_memberships SET joined_at = $1', [readBaseline]);

  const context: DemoContext = {
    language, now, admin, actor, t, ago, localInput, participantGroupId: participants.id,
  };
  await seedChats(context);
  await seedFiles(context);
  await seedTournaments(context);
  const screen = await saveScreenSettings(admin, '1', { shown: screenParts, seconds: '15', pageIds: screenPageIds });
  if (typeof screen !== 'object' || !('saved' in screen)) throw new Error('Could not set up the projector view.');
  return true;
}

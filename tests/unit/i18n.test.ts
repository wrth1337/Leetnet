import assert from 'node:assert/strict';
import { test } from 'node:test';
import { languageFromAcceptLanguage, resolveLanguage } from '../../src/domain/i18n/languages';
import { textsFor } from '../../src/domain/i18n/texts';

// Every text as [key path, text]; a function is called with sample values.
function entries(node: unknown, path: string): [string, string][] {
  if (typeof node === 'string') return [[path, node]];
  if (typeof node === 'function') return entries((node as (...values: unknown[]) => unknown)(...Array.from({ length: node.length }, () => 3)), path);
  return Object.entries(node as object).flatMap(([key, child]) => entries(child, path ? `${path}.${key}` : key));
}

// Words that are the same in both languages. Add to this list only on purpose.
const sameInBoth = new Set(['features.items.chat.name', 'account.appearance.skin', 'account.profile.nickname', 'account.admin', 'login.nickname', 'navigation.chat', 'chat.title', 'chat.preview.sender', 'chat.sidebar.chats', 'navigation.appVersion', 'account.appearance.skinCurrent', 'time.seconds', 'files.table.columns.name', 'files.table.sortChoices.nameAsc', 'files.table.sortChoices.nameDesc', 'files.uploads.panel', 'files.share.chat', 'admin.log.person', 'admin.members.columns.nickname', 'admin.members.columns.name', 'admin.permissions.grantLabel', 'admin.participants.status', 'admin.participants.nickname', 'admin.participantDialogs.nickname', 'admin.import.columns.name', 'admin.import.columns.nickname', 'admin.import.credentialsHeader.2', 'common.defaultGroupNames.admin', 'common.adminBadge', 'common.detailsOf', 'common.groupColors.neutral', 'common.groupColors.orange', 'common.groupColors.pink', 'adminContent.categories.positionTerm', 'adminContent.filesTabs.downloads', 'adminContent.filesTabs.uploads', 'adminContent.pages.navigation', 'adminContent.pages.withTitle', 'adminContent.announcements.withTitle', 'content.editor.format.link', 'content.editor.format.code', 'content.editor.body', 'content.editor.examples.linkResult', 'content.editor.examples.code', 'gallery.samples.benno', 'gallery.samples.bennoInitials', 'gallery.samples.tina', 'gallery.samples.tinaInitials', 'gallery.samples.paul', 'gallery.samples.paulInitials', 'gallery.samples.otherInitials', 'gallery.buttons.standard', 'gallery.fields.name', 'gallery.fields.nameValue', 'gallery.fields.nickname', 'gallery.fields.nicknameValue', 'gallery.chips.admins', 'gallery.chips.status', 'gallery.chips.neutral', 'gallery.tables.admin', 'gallery.tables.nickname', 'home.profile.team', 'tournaments.labels.entryKinds.team', 'tournaments.form.optional', 'tournamentsPlay.standings.team', 'tournamentsPlay.standings.columns.difference.short', 'tournamentsPlay.leaderboard.team', 'tournamentsPlay.match.by.after', 'tournamentsTeams.card.noTeamLink', 'tournamentsTeams.list.title', 'tournamentsView.tabs.teams', 'tournamentsView.dialogs.optionalRound', 'tournamentsView.dialogs.personAction', 'screen.bar.online',
  // Names of systems and browsers.
  ...[0, 1, 2, 4, 5].map((device) => `https.devices.${device}.name`)]);

test('Every key has its own non-empty text in both languages.', () => {
  const german = new Map(entries(textsFor('de'), ''));
  const english = new Map(entries(textsFor('en'), ''));
  assert.deepEqual([...english.keys()].sort(), [...german.keys()].sort());
  for (const [key, text] of english) {
    assert.ok(text.trim(), `${key} is empty`);
    assert.ok(german.get(key)!.trim(), `${key} is empty in German`);
    // Values joined without words of their own, like "4 Min. 3 s", are alike by nature.
    if (!sameInBoth.has(key) && key !== 'time.both') assert.notEqual(text, german.get(key), `${key} is not translated`);
  }
});

test('The first supported language from Accept-Language applies, by weight.', () => {
  assert.equal(languageFromAcceptLanguage('en-GB,en;q=0.9'), 'en');
  assert.equal(languageFromAcceptLanguage('fr-FR, de;q=0.5, en;q=0.8'), 'en');
  assert.equal(languageFromAcceptLanguage('de-AT'), 'de');
  assert.equal(languageFromAcceptLanguage('en;q=0, de;q=0.1'), 'de');
  assert.equal(languageFromAcceptLanguage('fr, *;q=0.5'), null);
  assert.equal(languageFromAcceptLanguage(''), null);
  assert.equal(languageFromAcceptLanguage(null), null);
});

test('The choice on the account overrides the cookie, the cookie the browser, otherwise the fallback.', () => {
  assert.equal(resolveLanguage({ account: 'de', cookie: 'en', acceptLanguage: 'en' }), 'de');
  assert.equal(resolveLanguage({ account: null, cookie: 'en', acceptLanguage: 'de' }), 'en');
  assert.equal(resolveLanguage({ cookie: 'xx', acceptLanguage: 'en-US' }), 'en');
  assert.equal(resolveLanguage({ acceptLanguage: 'fr-FR, es;q=0.8' }), 'en');
  assert.equal(resolveLanguage({ acceptLanguage: '*' }), 'de');
  assert.equal(resolveLanguage({}), 'de');
});

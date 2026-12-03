import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canCreateAnnouncement, canDeleteAnnouncement, canEditAnnouncement } from '../../src/domain/announcements';
import { maximumTitleLength, normalizeContentInput } from '../../src/domain/content-input';
import { canCreatePage, canEditPage, canManageAllPages } from '../../src/domain/pages';

const editor = { id: 1, groups: [{ isAdminGroup: false, grantedActions: ['pages.publish'] }] };
const kitchen = { id: 2, groups: [{ isAdminGroup: false, grantedActions: ['announcements.publish'] }] };
const admin = { id: 4, groups: [{ isAdminGroup: true, grantedActions: [] }] };

test('Der Autor mit Veröffentlichungsrecht darf die eigene Seite bearbeiten.', () => {
  assert.equal(canCreatePage(editor), true);
  assert.equal(canEditPage(editor, { authorId: '1' }), true);
});

test('Die Seite eines anderen Autors ist trotz Recht gesperrt.', () => {
  assert.equal(canEditPage({ ...editor, id: 3 }, { authorId: 1 }), false);
});

test('Ohne Veröffentlichungsrecht kann ein Konto weder anlegen noch bearbeiten, auch als Autor.', () => {
  assert.equal(canCreatePage(kitchen), false);
  assert.equal(canEditPage(kitchen, { authorId: 2 }), false);
  assert.equal(canCreatePage(null), false);
});

test('Der frühere Schlüssel posts.publish gewährt kein Seitenrecht mehr.', () => {
  const legacy = { id: 5, groups: [{ isAdminGroup: false, grantedActions: ['posts.publish'] }] };
  assert.equal(canCreatePage(legacy), false);
  assert.equal(canEditPage(legacy, { authorId: 5 }), false);
});

test('Titel und Text werden getrimmt und begrenzt.', () => {
  assert.deepEqual(normalizeContentInput(' Titel ', ' Text\n'), { title: 'Titel', body: 'Text' });
  assert.deepEqual(normalizeContentInput('Titel', 'a\r\nb'), { title: 'Titel', body: 'a\nb' });
  assert.equal(normalizeContentInput('  ', 'Text'), null);
  assert.equal(normalizeContentInput('Titel', ''), null);
  assert.equal(normalizeContentInput('x'.repeat(maximumTitleLength + 1), 'Text'), null);
  assert.equal(normalizeContentInput('a\0', 'Text'), null);
  assert.equal(normalizeContentInput(1, 'Text'), null);
});

test('Seitenrecht und Ankündigungsrecht ersetzen einander nicht.', () => {
  assert.equal(canCreateAnnouncement(kitchen), true);
  assert.equal(canCreateAnnouncement(editor), false);
  assert.equal(canCreatePage(kitchen), false);
});

test('Admins dürfen Seiten und Ankündigungen anlegen, ohne dass ihre Gruppe eine Freigabe hat.', () => {
  assert.equal(canCreatePage(admin), true);
  assert.equal(canCreateAnnouncement(admin), true);
});

test('Eine Ankündigung bearbeitet jedes Konto mit Ankündigungsrecht, ein Konto mit nur dem Seitenrecht nicht.', () => {
  assert.equal(canEditAnnouncement(kitchen), true);
  assert.equal(canEditAnnouncement(editor), false);
  assert.equal(canEditPage(kitchen, { authorId: 2 }), false);
});

test('Ankündigungen löschen nur Admins, auch nicht die Küche mit Ankündigungsrecht.', () => {
  assert.equal(canDeleteAnnouncement(admin), true);
  assert.equal(canDeleteAnnouncement(kitchen), false);
  assert.equal(canDeleteAnnouncement(null), false);
});

test('Ein Admin bearbeitet und löscht fremde Seiten ohne Gruppenfreigabe.', () => {
  assert.equal(canEditPage(admin, { authorId: 1 }), true);
  assert.equal(canManageAllPages(admin), true);
});

test('Ein Redaktionsmitglied bearbeitet fremde Seiten nicht und löscht auch eigene nicht.', () => {
  assert.equal(canEditPage(editor, { authorId: 9 }), false);
  assert.equal(canEditPage(editor, { authorId: 1 }), true);
  assert.equal(canManageAllPages(editor), false);
  assert.equal(canManageAllPages(kitchen), false);
  assert.equal(canManageAllPages(null), false);
});

test('Eine entzogene Admin-Mitgliedschaft nimmt die Rechte an fremden Seiten zurück.', () => {
  const former = { id: 4, groups: [{ isAdminGroup: false, grantedActions: ['pages.publish'] }] };
  assert.equal(canEditPage(former, { authorId: 1 }), false);
  assert.equal(canManageAllPages(former), false);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { describeAdminEvent } from '../../src/domain/admin-events';

test('The summary names the action and its target with name and id.', () => {
  assert.deepEqual(describeAdminEvent({ action: 'account.password-reset', target: { id: '12', name: 'Tobi' } }), {
    targetKind: 'account', summary: 'Reset the password of account "Tobi" (#12)', details: {},
  });
  assert.deepEqual(describeAdminEvent({
    action: 'group.member-added', target: { id: '3', name: 'Orga' }, details: { account: { id: '12', name: 'Tobi' } },
  }), {
    targetKind: 'group', summary: 'Added account "Tobi" (#12) to group "Orga" (#3)', details: { account: { id: '12', name: 'Tobi' } },
  });
  assert.equal(describeAdminEvent({ action: 'schedule-item.deleted', target: { id: '4', name: 'Pizza' } }).summary,
    'Deleted schedule item "Pizza" (#4)');
  assert.equal(describeAdminEvent({ action: 'setting.feature-switched', details: { feature: 'chat', enabled: false } }).summary,
    'Switched the feature chat off');
});

test('A target without a name is named by its id.', () => {
  const { summary } = describeAdminEvent({
    action: 'message.removed', target: { id: '7' }, details: { sender: { id: '1', name: 'Anna' }, room: { id: '2', name: 'LAN' } },
  });
  assert.equal(summary, 'Removed message #7 by account "Anna" (#1) from room "LAN" (#2)');
});

test('A name cannot break the line or pass for a part of the sentence.', () => {
  const { summary } = describeAdminEvent({ action: 'page.deleted', target: { id: '1', name: 'A" (#2)\nDeleted page "B' } });
  assert.equal(summary, 'Deleted page "A\\" (#2)\\nDeleted page \\"B" (#1)');
});

// Backups are no actions of the server, so their scripts write the entries; both have to use the same keys.
test('The scripts write backups and restores into the log.', () => {
  const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
  assert.match(read('compose.yaml'), /INSERT INTO admin_events[^;]*'backup\.created', 'backup'/);
  const command = read('release/leetnet');
  for (const action of ['backup.created', 'backup.restored']) assert.ok(command.includes(`record_event ${action} `), action);
});

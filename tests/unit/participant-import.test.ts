import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseCsv } from '../../src/domain/csv';
import {
  formatCredentialsCsv, isImportable, planImport, readImportFile, type ImportRow,
} from '../../src/domain/participant-import';
import { normalizePersonName } from '../../src/domain/participant-name';

const fields = (text: string) => parseCsv(text)?.map((record) => record.fields);

function rowsOf(text: string): ImportRow[] {
  const file = readImportFile('de', text);
  assert.equal(file.kind, 'rows', file.kind === 'file-error' ? file.message : '');
  return file.kind === 'rows' ? file.rows : [];
}

const fileError = (text: unknown) => {
  const file = readImportFile('de', text);
  return file.kind === 'file-error' ? file.message : null;
};

test('Semicolon or comma are detected from the header line.', () => {
  assert.deepEqual(fields('Vorname;Nachname\nJörg;Müller'), [['Vorname', 'Nachname'], ['Jörg', 'Müller']]);
  assert.deepEqual(fields('Vorname,Nachname,Gruppen\nA,B,"Orga, Helfer"'), [['Vorname', 'Nachname', 'Gruppen'], ['A', 'B', 'Orga, Helfer']]);
  // With ";" a comma is ordinary text.
  assert.deepEqual(fields('Vorname;Gruppen\nA;Orga,Helfer'), [['Vorname', 'Gruppen'], ['A', 'Orga,Helfer']]);
});

test('Quotation marks, line breaks in them, BOM, CRLF and empty lines are understood.', () => {
  assert.deepEqual(parseCsv('\uFEFFa;b\r\n\r\n"x ""y"";z";"1\r\n2"\r\n;\r\nc;d\r\n'), [
    { line: 1, fields: ['a', 'b'] },
    { line: 3, fields: ['x "y";z', '1\n2'] },
    { line: 6, fields: ['c', 'd'] },
  ]);
  // A quote inside an unquoted field is just a character.
  assert.deepEqual(fields('a;b\n1"2;3'), [['a', 'b'], ['1"2', '3']]);
  assert.equal(parseCsv('a;b\n"offen;1\n'), null);
});

test('The columns may be in any order and any capitalisation.', () => {
  assert.deepEqual(rowsOf('\uFEFFnachname; VORNAME ;platz;;\nMüller; Jörg ; B12;;'), [
    { line: 2, firstName: 'Jörg', lastName: 'Müller', seat: 'B12', groups: '', tooManyFields: false },
  ]);
});

test('An unusable file is rejected as a whole.', () => {
  assert.match(fileError('')!, /leer/);
  assert.match(fileError(null)!, /CSV-Datei/);
  assert.match(fileError('Vorname;Nachname\n')!, /keine Zeile/);
  assert.match(fileError('Vorname;Platz\nA;1')!, /„Vorname“ und „Nachname“/);
  assert.match(fileError('Vorname;Nachname;Plaz\nA;B;1')!, /Unbekannte Spalte „Plaz“/);
  assert.match(fileError('Vorname;Nachname;vorname\nA;B;C')!, /doppelt/);
  assert.match(fileError('Vorname;Nachname\n"A;B')!, /Anführungszeichen/);
  assert.match(fileError('Vorname;Nachname\nJ\uFFFDrg;B')!, /UTF-8/);
  const rows = (count: number) => `Vorname;Nachname\n${'A;B\n'.repeat(count)}`;
  assert.equal(fileError(rows(500)), null);
  assert.match(fileError(rows(501))!, /höchstens 500/);
  assert.match(fileError('x'.repeat(200_001))!, /zu groß/);
});

test('Every faulty row states its row number and reasons.', () => {
  const plan = planImport('de', rowsOf([
    'Vorname;Nachname;Platz;Gruppen',
    ';Ohne;;',
    'Ohne;;;',
    `Lang;Platz;${'x'.repeat(21)};`,
    'Frem;De;;Orga,Gibtsnicht',
    'Zu;Viel;;;mehr',
    `${'x'.repeat(81)};Name;;`,
    'Gut;Zeile;;',
  ].join('\n')), [], [{ id: '3', name: 'Orga', color: 'green' }]);

  assert.deepEqual(plan.map((row) => [row.line, row.errors]), [
    [2, ['Vorname fehlt']],
    [3, ['Nachname fehlt']],
    [4, ['Platz zu lang']],
    [5, ['Unbekannte Gruppe „Gibtsnicht“']],
    [6, ['Mehr Felder als Spalten']],
    [7, ['Vorname zu lang']],
    [8, []],
  ]);
  assert.deepEqual(plan.map((row) => row.nickname), [null, null, null, null, null, null, 'GZeile']);
  assert.equal(isImportable(plan), false);
  // The preview shows a known group in its colour and an unknown one without.
  assert.deepEqual(plan[3]!.groups, [{ name: 'Orga', color: 'green' }, { name: 'Gibtsnicht', color: null }]);
});

test('A name is one line without control characters, on import as on single creation.', () => {
  assert.equal(normalizePersonName(' Jörg '), 'Jörg');
  assert.equal(normalizePersonName('Jö\trg'), null);
  assert.equal(normalizePersonName('Jö\nrg'), null);
  const [row] = planImport('de', rowsOf('Vorname;Nachname\n"Jö\nrg";Müller'), [], []);
  assert.deepEqual(row?.errors, ['Vorname enthält unsichtbare Zeichen oder mischt verschiedene Alphabete']);
});

test('Nicknames are unique within the import too, case-insensitively.', () => {
  const plan = planImport('de', rowsOf('Vorname;Nachname\nMax;Muster\nMia;Muster\nMo;muster\nÖzil;Ärger'), ['mmuster2'], []);
  assert.deepEqual(plan.map((row) => row.nickname), ['MMuster', 'MMuster3', 'Mmuster4', 'ÖÄrger']);
  assert.equal(isImportable(plan), true);
});

test('Groups are found case-insensitively and assigned only once; the seat is taken over.', () => {
  const [row] = planImport('de', 
    rowsOf('Vorname,Nachname,Platz,Gruppen\nA,B,Tisch 3/4,"orga, Orga ,TURNIERLEITUNG,"'),
    [], [{ id: '3', name: 'Orga', color: 'green' }, { id: '4', name: 'Turnierleitung', color: 'neutral' }],
  );
  assert.deepEqual(row, {
    line: 2, firstName: 'A', lastName: 'B', seat: 'Tisch 3/4',
    groupIds: ['3', '4'], groups: [{ name: 'Orga', color: 'green' }, { name: 'Turnierleitung', color: 'neutral' }],
    nickname: 'AB', errors: [],
  });
});

test('The saved credentials can be read in again.', () => {
  const csv = formatCredentialsCsv('de', [
    { firstName: 'Jörg', lastName: 'Mü;ller "J"', seat: null, nickname: 'JMü', password: 'AbendAdler1234' },
  ]);
  assert.equal(csv.startsWith('\uFEFF'), true);
  assert.deepEqual(fields(csv), [
    ['Vorname', 'Nachname', 'Nickname', 'Passwort', 'Platz'],
    ['Jörg', 'Mü;ller "J"', 'JMü', 'AbendAdler1234', ''],
  ]);
});

test('The header line may name English columns, the messages follow the language', () => {
  const file = readImportFile('en', 'First name;Last name;Seat;Groups\nTina;Berger;B12;Participants');
  assert.equal(file.kind, 'rows');
  const rows = file.kind === 'rows' ? file.rows : [];
  assert.deepEqual([rows[0]?.firstName, rows[0]?.seat], ['Tina', 'B12']);
  const [row] = planImport('en', rows, [], [{ id: '7', name: 'Participants', color: 'neutral', otherNames: ['Teilnehmer'] }]);
  assert.deepEqual(row?.groupIds, ['7']);
  assert.deepEqual(row?.groups, [{ name: 'Participants', color: 'neutral' }]);
  const [unknown] = planImport('en', rowsOf('Vorname;Nachname;Platz;Gruppen\n;Ohne;;Nirgends'), [], []);
  assert.deepEqual(unknown?.errors, ['First name is missing', 'Unknown group “Nirgends”']);
  const error = readImportFile('en', 'Foo;Bar\nA;B');
  assert.deepEqual(error, { kind: 'file-error', message: 'Unknown column “Foo”. Allowed are First name, Last name, Seat and Groups.' });
  assert.match(formatCredentialsCsv('en', []), /^\uFEFFFirst name;Last name;Nickname;Password;Seat\r\n$/);
});

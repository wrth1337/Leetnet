// Many accounts at once from a CSV file. The preview and the creation apply these same rules.
import { parseCsv } from './csv';
import { generateDefaultNickname } from './default-nickname';
import type { GroupColor } from './group-colors';
import { maximumPersonNameLength, normalizePersonName } from './participant-name';
import { maximumSeatLength, normalizeSeat } from './seat';
import { characterCount } from './text';

export const maximumImportRows = 500;
export const maximumImportCharacters = 200_000;

const columns = { vorname: 'firstName', nachname: 'lastName', platz: 'seat', gruppen: 'groups' } as const;
type Column = (typeof columns)[keyof typeof columns];

// One data line as it was entered; a missing column is an empty text.
export type ImportRow = Record<Column, string> & { line: number; tooManyFields: boolean };

export type ImportFile = { kind: 'file-error'; message: string } | { kind: 'rows'; rows: ImportRow[] };

export function readImportFile(text: unknown): ImportFile {
  const fileError = (message: string) => ({ kind: 'file-error' as const, message });
  if (typeof text !== 'string') return fileError('Wähle eine CSV-Datei oder füge ihren Text ein.');
  if (text.length > maximumImportCharacters) return fileError(`Die Datei ist zu groß. Importiere höchstens ${maximumImportRows} Zeilen auf einmal.`);
  // The browser reads files as UTF-8 and puts this character where the bytes are something else.
  if (text.includes('\uFFFD')) return fileError('Die Datei ist nicht in UTF-8 gespeichert. Speichere sie als „CSV UTF-8“.');
  const records = parseCsv(text);
  if (records === null) return fileError('Ein Anführungszeichen wird nicht geschlossen.');
  const [header, ...data] = records;
  if (!header) return fileError('Die Datei ist leer.');

  const names = header.fields.map((name) => name.trim());
  // Spreadsheets like to append empty columns.
  while (names.at(-1) === '') names.pop();
  const found: Column[] = [];
  for (const name of names) {
    const key = name.toLocaleLowerCase('de');
    if (!Object.hasOwn(columns, key)) {
      return fileError(`Unbekannte Spalte „${name}“. Erlaubt sind Vorname, Nachname, Platz und Gruppen.`);
    }
    const column = columns[key as keyof typeof columns];
    if (found.includes(column)) return fileError(`Die Spalte „${name}“ kommt doppelt vor.`);
    found.push(column);
  }
  if (!found.includes('firstName') || !found.includes('lastName')) {
    return fileError('Die erste Zeile muss die Spalten „Vorname“ und „Nachname“ nennen.');
  }
  if (data.length === 0) return fileError('Unter der Kopfzeile steht keine Zeile.');
  if (data.length > maximumImportRows) return fileError(`Die Datei hat ${data.length} Zeilen. Möglich sind höchstens ${maximumImportRows}.`);

  return {
    kind: 'rows',
    rows: data.map(({ line, fields }) => {
      const row: ImportRow = {
        line, firstName: '', lastName: '', seat: '', groups: '',
        tooManyFields: fields.slice(found.length).some((value) => value.trim() !== ''),
      };
      found.forEach((column, index) => { row[column] = fields[index]?.trim() ?? ''; });
      return row;
    }),
  };
}

export type ImportGroup = { id: string; name: string; color: GroupColor };

// What becomes of one line: an account with this nickname, or the reasons why not (then `nickname` is null).
export type ImportPlanRow = {
  line: number;
  firstName: string;
  lastName: string;
  seat: string | null;
  groupIds: string[];
  // As shown in the preview: the known ones with their colour, then the unknown ones (`color` null).
  groups: { name: string; color: GroupColor | null }[];
  nickname: string | null;
  errors: string[];
};

function checkName(value: string, label: string): string | null {
  if (!value) return `${label} fehlt`;
  if (characterCount(value) > maximumPersonNameLength) return `${label} zu lang`;
  return normalizePersonName(value) === null ? `${label} enthält ungültige Zeichen` : null;
}

export function planImport(
  rows: readonly ImportRow[], existingNicknames: readonly string[], groups: readonly ImportGroup[],
): ImportPlanRow[] {
  const groupByName = new Map(groups.map((group) => [group.name.toLocaleLowerCase('de'), group]));
  const taken = [...existingNicknames];
  return rows.map((row) => {
    const errors = [checkName(row.firstName, 'Vorname'), checkName(row.lastName, 'Nachname')]
      .filter((error) => error !== null);
    const seat = normalizeSeat(row.seat);
    if (seat === null) {
      errors.push(characterCount(row.seat) > maximumSeatLength ? 'Platz zu lang' : 'Platz enthält ungültige Zeichen');
    }
    const chosen = new Map<string, ImportGroup>();
    const unknown: string[] = [];
    for (const name of row.groups.split(',').map((entry) => entry.trim()).filter(Boolean)) {
      const group = groupByName.get(name.toLocaleLowerCase('de'));
      if (group) chosen.set(group.id, group);
      else {
        errors.push(`Unbekannte Gruppe „${name}“`);
        unknown.push(name);
      }
    }
    if (row.tooManyFields) errors.push('Mehr Felder als Spalten');

    let nickname: string | null = null;
    if (errors.length === 0) {
      nickname = generateDefaultNickname(row.firstName, row.lastName, taken);
      taken.push(nickname);
    }
    return {
      line: row.line,
      firstName: row.firstName,
      lastName: row.lastName,
      seat: seat ? seat.seat : row.seat,
      groupIds: [...chosen.keys()],
      groups: [
        ...[...chosen.values()].map(({ name, color }) => ({ name, color })),
        ...unknown.map((name) => ({ name, color: null })),
      ],
      nickname,
      errors,
    };
  });
}

export const isImportable = (plan: readonly ImportPlanRow[]) => plan.every((row) => row.errors.length === 0);

// The one answer that contains the passwords.
export type ImportedAccount = {
  firstName: string; lastName: string; seat: string | null; nickname: string; password: string;
};

// For "Als CSV speichern", with the separator and byte order mark that a German spreadsheet expects.
export function formatCredentialsCsv(accounts: readonly ImportedAccount[]): string {
  const quote = (value: string) => /[;"\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
  const lines = [
    ['Vorname', 'Nachname', 'Nickname', 'Passwort', 'Platz'],
    ...accounts.map((account) => [account.firstName, account.lastName, account.nickname, account.password, account.seat ?? '']),
  ];
  return `\uFEFF${lines.map((fields) => fields.map(quote).join(';')).join('\r\n')}\r\n`;
}

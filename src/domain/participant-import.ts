// Many accounts at once from a CSV file. The preview and the creation apply these same rules.
import { parseCsv } from './csv';
import { generateDefaultNickname } from './default-nickname';
import type { GroupColor } from './group-colors';
import { maximumPersonNameLength, normalizePersonName } from './participant-name';
import { maximumSeatLength, normalizeSeat } from './seat';
import type { Language } from './i18n/languages';
import { textsFor } from './i18n/texts';
import { characterCount } from './text';

export const maximumImportRows = 500;
export const maximumImportCharacters = 200_000;

// The first line may name the columns in either language, whatever language the importing admin reads.
const columns = {
  vorname: 'firstName', nachname: 'lastName', platz: 'seat', gruppen: 'groups',
  'first name': 'firstName', 'last name': 'lastName', seat: 'seat', groups: 'groups',
} as const;
type Column = (typeof columns)[keyof typeof columns];

// One data line as it was entered; a missing column is an empty text.
export type ImportRow = Record<Column, string> & { line: number; tooManyFields: boolean };

export type ImportFile = { kind: 'file-error'; message: string } | { kind: 'rows'; rows: ImportRow[] };

export function readImportFile(language: Language, text: unknown): ImportFile {
  const texts = textsFor(language).admin.import.file;
  const fileError = (message: string) => ({ kind: 'file-error' as const, message });
  if (typeof text !== 'string') return fileError(texts.choose);
  if (text.length > maximumImportCharacters) return fileError(texts.tooLarge(maximumImportRows));
  // The browser reads files as UTF-8 and puts this character where the bytes are something else.
  if (text.includes('\uFFFD')) return fileError(texts.notUtf8);
  const records = parseCsv(text);
  if (records === null) return fileError(texts.openQuote);
  const [header, ...data] = records;
  if (!header) return fileError(texts.empty);

  const names = header.fields.map((name) => name.trim());
  // Spreadsheets like to append empty columns.
  while (names.at(-1) === '') names.pop();
  const found: Column[] = [];
  for (const name of names) {
    const key = name.toLocaleLowerCase('de');
    if (!Object.hasOwn(columns, key)) {
      return fileError(texts.unknownColumn(name));
    }
    const column = columns[key as keyof typeof columns];
    if (found.includes(column)) return fileError(texts.duplicateColumn(name));
    found.push(column);
  }
  if (!found.includes('firstName') || !found.includes('lastName')) {
    return fileError(texts.missingColumns);
  }
  if (data.length === 0) return fileError(texts.noRows);
  if (data.length > maximumImportRows) return fileError(texts.tooManyRows(data.length, maximumImportRows));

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

// `name` is the one shown; `otherNames` are further names the file may use for the group.
export type ImportGroup = { id: string; name: string; color: GroupColor; otherNames?: readonly string[] };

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

// `name` is the form that is stored; with an error it stays as entered.
function checkName(texts: ReturnType<typeof rowTexts>, value: string, label: string): { name: string; error: string | null } {
  if (!value) return { name: value, error: texts.missing(label) };
  if (characterCount(value) > maximumPersonNameLength) return { name: value, error: texts.tooLong(label) };
  const name = normalizePersonName(value);
  return name === null ? { name: value, error: texts.invalidCharacters(label) } : { name, error: null };
}

const rowTexts = (language: Language) => textsFor(language).admin.import.row;

// A group is found by each of its `names`: a default group answers to the name it has stored and to the one it shows.
export function planImport(
  language: Language, rows: readonly ImportRow[], existingNicknames: readonly string[], groups: readonly ImportGroup[],
): ImportPlanRow[] {
  const texts = rowTexts(language);
  const groupByName = new Map(groups.flatMap((group) =>
    [group.name, ...(group.otherNames ?? [])].map((name) => [name.toLocaleLowerCase('de'), group] as const)));
  const taken = [...existingNicknames];
  return rows.map((row) => {
    const first = checkName(texts, row.firstName, texts.firstName);
    const last = checkName(texts, row.lastName, texts.lastName);
    const errors = [first.error, last.error].filter((error) => error !== null);
    const seat = normalizeSeat(row.seat);
    if (seat === null) {
      errors.push(characterCount(row.seat) > maximumSeatLength ? texts.seatTooLong : texts.seatInvalid);
    }
    const chosen = new Map<string, ImportGroup>();
    const unknown: string[] = [];
    for (const name of row.groups.split(',').map((entry) => entry.trim()).filter(Boolean)) {
      const group = groupByName.get(name.toLocaleLowerCase('de'));
      if (group) chosen.set(group.id, group);
      else {
        errors.push(texts.unknownGroup(name));
        unknown.push(name);
      }
    }
    if (row.tooManyFields) errors.push(texts.tooManyFields);

    let nickname: string | null = null;
    if (errors.length === 0) {
      nickname = generateDefaultNickname(first.name, last.name, taken);
      taken.push(nickname);
    }
    return {
      line: row.line,
      firstName: first.name,
      lastName: last.name,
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

// For "Als CSV speichern", with the separator and byte order mark that a spreadsheet in Germany expects.
export function formatCredentialsCsv(language: Language, accounts: readonly ImportedAccount[]): string {
  const quote = (value: string) => /[;"\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
  const lines = [
    textsFor(language).admin.import.credentialsHeader,
    ...accounts.map((account) => [account.firstName, account.lastName, account.nickname, account.password, account.seat ?? '']),
  ];
  return `\uFEFF${lines.map((fields) => fields.map(quote).join(';')).join('\r\n')}\r\n`;
}

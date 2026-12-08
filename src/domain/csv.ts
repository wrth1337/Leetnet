// Reads CSV text (RFC 4180) as spreadsheets save it: ";" or ",", quoted fields with "" and line breaks, an
// optional byte order mark and any kind of line ending.
import { normalizeLineBreaks } from './text';

// `line` is where the record starts in the file, counted from 1.
export type CsvRecord = { line: number; fields: string[] };

// The header line decides: a semicolon outside of quotes means ";", otherwise ",".
function detectDelimiter(text: string): ';' | ',' {
  let quoted = false;
  for (const character of text.trimStart()) {
    if (character === '"') quoted = !quoted;
    else if (!quoted && character === ';') return ';';
    else if (!quoted && character === '\n') break;
  }
  return ',';
}

// Records without any content are left out. null: a quoted field is never closed.
export function parseCsv(input: string): CsvRecord[] | null {
  const text = normalizeLineBreaks(input.replace(/^\uFEFF/, ''));
  const delimiter = detectDelimiter(text);
  const records: CsvRecord[] = [];
  let fields: string[] = [];
  let field = '';
  let quoted = false;
  let line = 1;
  let start = 1;

  const endRecord = () => {
    fields.push(field);
    if (fields.some((value) => value.trim() !== '')) records.push({ line: start, fields });
    fields = [];
    field = '';
  };

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]!;
    if (character === '\n') line += 1;
    if (quoted) {
      if (character !== '"') field += character;
      else if (text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else quoted = false;
    } else if (character === '"' && field.trim() === '') {
      quoted = true;
      field = '';
    } else if (character === delimiter) {
      fields.push(field);
      field = '';
    } else if (character === '\n') {
      endRecord();
      start = line;
    } else field += character;
  }
  if (quoted) return null;
  endRecord();
  return records;
}

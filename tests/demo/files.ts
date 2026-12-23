// The file categories of the demo party, with small generated files of every kind, uploaded like a browser does it.
import { crc32, deflateRawSync } from 'node:zlib';
import { createCategory, setCategoryGrant } from '../../src/server/files/categories';
import { appendChunk, createUpload, finishUpload } from '../../src/server/files/uploads';
import { getDatabasePool } from '../../src/server/database';
import { prepareFileStorage } from '../../src/server/files/storage';
import { solidPng } from '../fixtures/images';
import { saved, type DemoContext } from './context';

// A ZIP archive with one text file in it.
function zip(name: string, text: string): Buffer {
  const content = Buffer.from(text);
  const packed = deflateRawSync(content);
  const file = Buffer.from(name);
  const header = (signature: number, length: number) => {
    const bytes = Buffer.alloc(length);
    bytes.writeUInt32LE(signature);
    return bytes;
  };
  // The fields that the local header and the directory entry share, from the version on.
  const describe = (bytes: Buffer, at: number) => {
    bytes.writeUInt16LE(20, at);
    bytes.writeUInt16LE(8, at + 4);
    bytes.writeUInt32LE(crc32(content), at + 10);
    bytes.writeUInt32LE(packed.length, at + 14);
    bytes.writeUInt32LE(content.length, at + 18);
    bytes.writeUInt16LE(file.length, at + 22);
  };
  const local = header(0x04034b50, 30);
  describe(local, 4);
  const entry = header(0x02014b50, 46);
  entry.writeUInt16LE(20, 4);
  describe(entry, 6);
  const end = header(0x06054b50, 22);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(entry.length + file.length, 12);
  end.writeUInt32LE(local.length + file.length + packed.length, 16);
  return Buffer.concat([local, file, packed, entry, file, end]);
}

// A one-page PDF with one line of text.
function pdf(line: string): Buffer {
  const stream = `BT /F1 18 Tf 50 780 Td (${line.replace(/[()\\]/g, '\\$&')}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let text = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const at = text.length;
    text += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return at;
  });
  const xref = text.length;
  text += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  text += offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('');
  return Buffer.from(`${text}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`, 'latin1');
}

// Only the two boxes that name an MP4 file, with no picture in it: enough to list and download.
function mp4(): Buffer {
  const box = (type: string, body: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(body.length + 8);
    return Buffer.concat([length, Buffer.from(type), body]);
  };
  return Buffer.concat([box('ftyp', Buffer.from('isom\0\0\x02\0isommp41', 'latin1')), box('mdat', Buffer.alloc(2048))]);
}

export async function seedFiles(context: DemoContext): Promise<void> {
  const { t, admin, actor, ago } = context;
  const database = getDatabasePool();
  // The app prepares its storage when it starts; here it has not started yet.
  await prepareFileStorage();
  const category = async (name: string, access: 'upload' | 'download') => {
    const { id } = saved(await createCategory(admin, name));
    saved(await setCategoryGrant(admin, id, context.participantGroupId, access));
    return id;
  };
  const patches = await category('Patches & Maps', 'upload');
  const games = await category(t('Spiele', 'Games'), 'download');
  const photos = await category(t('Fotos', 'Photos'), 'upload');

  const note = (title: string) => `${title}\n${'ColdOak LAN\n'.repeat(40)}`;
  const files: [category: string, name: string, type: string, content: Buffer, uploader: string, minutesAgo: number][] = [
    [patches, 'ut2004-patch-3369.zip', 'application/zip', zip('readme.txt', note('UT2004 patch')), 'Pixel', 25 * 60],
    [patches, 'cs16-mappack-coldoak.zip', 'application/zip', zip('maps.txt', note('de_dust2\ncs_office')), 'Kabelsalat', 310],
    [patches, 'aoe2-scenarios.zip', 'application/zip', zip('scenarios.txt', note('Black Forest')), 'Sushi', 120],
    [patches, t('serverliste.txt', 'serverlist.txt'), 'text/plain',
      Buffer.from('Counter-Strike 1.6  10.0.0.10:27015\nOpenTTD             10.0.0.11:3979\n'), 'Mimi', 45],
    [patches, t('hallenplan.pdf', 'floor-plan.pdf'), 'application/pdf', pdf(t('Hallenplan ColdOak LAN', 'ColdOak LAN floor plan')), 'Admin', 26 * 60],
    [games, 'openttd-14.zip', 'application/zip', zip('openttd.txt', note('OpenTTD 14')), 'Admin', 33 * 60],
    [games, t('spielregeln.txt', 'game-rules.txt'), 'text/plain', Buffer.from(note(t('Fair spielen.', 'Play fair.'))), 'Admin', 30 * 60],
    [photos, t('aufbau.png', 'setup.png'), 'image/png', solidPng(70, 110, 160, 320, 200), 'Byte', 20 * 60],
    [photos, t('grillen.png', 'barbecue.png'), 'image/png', solidPng(190, 90, 50, 320, 200), 'Nova', 90],
    [photos, t('replay-finale.mp4', 'replay-final.mp4'), 'video/mp4', mp4(), 'Tobi', 60],
  ];
  for (const [categoryId, name, type, content, uploader, minutesAgo] of files) {
    const account = actor(uploader);
    const upload = saved(await createUpload(account, {
      categoryId, name, type, size: content.length, lastModified: ago(minutesAgo).getTime(),
    }));
    saved(await appendChunk(account, upload.id, { offset: 0, length: content.length, body: new Blob([new Uint8Array(content)]).stream() }));
    const { fileId } = saved(await finishUpload(account, upload.id));
    await database.query('UPDATE files SET uploaded_at = $2 WHERE id = $1', [fileId, ago(minutesAgo)]);
  }
}

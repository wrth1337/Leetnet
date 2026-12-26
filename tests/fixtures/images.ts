import { deflateSync, crc32 } from 'node:zlib';

const chunk = (type: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, checksum]);
};

// A real, solid-colour PNG (wide on purpose: the sidebar crops logos to a square).
export function solidPng(red: number, green: number, blue: number, width = 40, height = 20): Buffer {
  return png(width, height, () => [red, green, blue]);
}

export function png(width: number, height: number, pixel: (x: number, y: number) => readonly [number, number, number]): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  // Every row starts with its filter type, none.
  const rows = Array.from({ length: height }, (_, y) => Buffer.from([0, ...Array.from({ length: width }, (_, x) => pixel(x, y)).flat()]));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const jpegSegment = (marker: number, payload: Buffer) =>
  Buffer.concat([Buffer.from([0xff, marker, (payload.length + 2) >> 8, (payload.length + 2) & 0xff]), payload]);

// EXIF with the orientation and a position block (GPS latitude reference), as a phone writes it, little endian.
const exif = (orientation: number) => Buffer.concat([
  Buffer.from('Exif\0\0II*\0'), Buffer.from([8, 0, 0, 0, 2, 0]),
  Buffer.from([0x12, 0x01, 3, 0, 1, 0, 0, 0, orientation, 0, 0, 0]),
  Buffer.from([0x25, 0x88, 4, 0, 1, 0, 0, 0, 38, 0, 0, 0]),
  Buffer.from([0, 0, 0, 0]), Buffer.from('GPS-Ort 52.52N 13.40E'),
]);

// A JPEG as far as the server reads it: the segments of a phone photo around a few bytes of image data.
export function photoJpeg({ width = 40, height = 20, orientation = 1, progressive = false } = {}): Buffer {
  const scan = Buffer.from([0x11, 0xff, 0x00, 0x22, 0xff, 0xd0, 0x33]);
  const startOfScan = jpegSegment(0xda, Buffer.from([1, 1, 0, 0, 63, 0]));
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    jpegSegment(0xe0, Buffer.from([...Buffer.from('JFIF\0'), 1, 2, 0, 0, 1, 0, 1, 1, 1, 9, 9, 9])),
    jpegSegment(0xe1, exif(orientation)),
    jpegSegment(0xe1, Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>XMP-Ort</x:xmpmeta>')),
    jpegSegment(0xe2, Buffer.from('ICC_PROFILE\0Farbprofil')),
    jpegSegment(0xe2, Buffer.from('MPF\0Zweitbild')),
    jpegSegment(0xed, Buffer.from('Photoshop 3.0\0IPTC-Ort')),
    jpegSegment(0xfe, Buffer.from('Kommentar-Ort')),
    jpegSegment(0xdb, Buffer.alloc(65, 1)),
    jpegSegment(progressive ? 0xc2 : 0xc0, Buffer.from([8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0])),
    jpegSegment(0xc4, Buffer.alloc(20, 0)),
    startOfScan, scan,
    ...(progressive ? [jpegSegment(0xc4, Buffer.alloc(20, 0)), startOfScan, scan] : []),
    Buffer.from([0xff, 0xd9]),
    // A further picture behind the end, with a position of its own.
    Buffer.from([0xff, 0xd8]), jpegSegment(0xe1, exif(1)), Buffer.from([0xff, 0xd9]),
  ]);
}

export function gif(width: number, height: number): Buffer {
  const header = Buffer.from('GIF89a\0\0\0\0\0\0\0', 'latin1');
  header.writeUInt16LE(width, 6);
  header.writeUInt16LE(height, 8);
  return Buffer.concat([header, Buffer.from(';')]);
}

export function webp(kind: 'VP8 ' | 'VP8L' | 'VP8X', width: number, height: number): Buffer {
  const data = Buffer.alloc(10);
  if (kind === 'VP8 ') {
    data.set([0x9d, 0x01, 0x2a], 3);
    data.writeUInt16LE(width, 6);
    data.writeUInt16LE(height, 8);
  } else if (kind === 'VP8L') {
    data[0] = 0x2f;
    data.writeUInt32LE(((width - 1) | ((height - 1) << 14)) >>> 0, 1);
  } else {
    data.writeUIntLE(width - 1, 4, 3);
    data.writeUIntLE(height - 1, 7, 3);
  }
  const length = Buffer.alloc(4);
  length.writeUInt32LE(data.length);
  return Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.from(kind), length, data]);
}

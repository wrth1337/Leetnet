// What an uploaded image is, decided by its bytes and never by its name or the type the browser claims. SVG is not
// an image here.
import { cleanJpeg } from './jpeg-metadata';

export type ImageType = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';

export type InspectedImage = { type: ImageType; bytes: Uint8Array; width: number; height: number };

const startsWith = (bytes: Uint8Array, signature: readonly number[], offset = 0) =>
  signature.every((byte, index) => bytes[offset + index] === byte);

const ascii = (text: string) => [...text].map((character) => character.charCodeAt(0));

export function sniffImageType(bytes: Uint8Array): ImageType | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(bytes, ascii('GIF87a')) || startsWith(bytes, ascii('GIF89a'))) return 'image/gif';
  // "RIFF", four bytes of length, "WEBP"
  if (startsWith(bytes, ascii('RIFF')) && startsWith(bytes, ascii('WEBP'), 8)) return 'image/webp';
  return null;
}

type Size = { width: number; height: number };

const little = (bytes: Uint8Array, offset: number, count: number) =>
  bytes.subarray(offset, offset + count).reduceRight((value, byte) => value * 256 + byte, 0);
const big = (bytes: Uint8Array, offset: number, count: number) =>
  bytes.subarray(offset, offset + count).reduce((value, byte) => value * 256 + byte, 0);

function pngSize(bytes: Uint8Array): Size | null {
  // The header chunk comes first: length, "IHDR", width, height, five more bytes and the checksum.
  if (bytes.length < 33 || !startsWith(bytes, ascii('IHDR'), 12)) return null;
  return { width: big(bytes, 16, 4), height: big(bytes, 20, 4) };
}

function gifSize(bytes: Uint8Array): Size | null {
  return bytes.length < 13 ? null : { width: little(bytes, 6, 2), height: little(bytes, 8, 2) };
}

function webpSize(bytes: Uint8Array): Size | null {
  if (bytes.length < 30) return null;
  // Lossy: a frame tag of three bytes and a start code, then two 14-bit sizes.
  if (startsWith(bytes, ascii('VP8 '), 12)) {
    return startsWith(bytes, [0x9d, 0x01, 0x2a], 23)
      ? { width: little(bytes, 26, 2) & 0x3fff, height: little(bytes, 28, 2) & 0x3fff } : null;
  }
  // Lossless: a signature byte, then width and height minus one in 14 bits each.
  if (startsWith(bytes, ascii('VP8L'), 12)) {
    if (bytes[20] !== 0x2f) return null;
    const bits = little(bytes, 21, 4);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  // Extended: the canvas minus one, three bytes each.
  if (startsWith(bytes, ascii('VP8X'), 12)) return { width: little(bytes, 24, 3) + 1, height: little(bytes, 27, 3) + 1 };
  return null;
}

// The largest value the database column takes.
const maximumSide = 2 ** 31 - 1;

// Null for anything that is not one of the four formats with a readable size. `bytes` is what gets stored: a JPEG
// without its personal metadata, everything else unchanged.
export function inspectImage(bytes: Uint8Array): InspectedImage | null {
  const type = sniffImageType(bytes);
  if (!type) return null;
  if (type === 'image/jpeg') {
    const clean = cleanJpeg(bytes);
    return clean && { type, ...clean };
  }
  const size = { 'image/png': pngSize, 'image/gif': gifSize, 'image/webp': webpSize }[type](bytes);
  const fits = (side: number) => side > 0 && side <= maximumSide;
  return size && fits(size.width) && fits(size.height) ? { type, bytes, ...size } : null;
}

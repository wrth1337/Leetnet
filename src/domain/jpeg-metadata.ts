// Rebuilds a JPEG without personal metadata. Kept are the image data, JFIF (without its thumbnail), the colour
// profile and the Adobe colour marker. EXIF, XMP, IPTC, comments and further pictures go, as does everything behind
// the end of the image, where phones append more pictures with locations of their own. The orientation exists only
// in EXIF, so it is written back alone.

export type CleanJpeg = { bytes: Uint8Array; width: number; height: number };

const soi = 0xd8;
const eoi = 0xd9;
const sos = 0xda;
const app0 = 0xe0;
const app1 = 0xe1;
const app2 = 0xe2;
const app14 = 0xee;

// Start-of-frame markers; 0xc4, 0xc8 and 0xcc in this range are tables, not frames.
const isFrame = (marker: number) => marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
// Tables, restart interval and the other parts the decoder needs.
const isDecoderSegment = (marker: number) => isFrame(marker) || [0xc4, 0xcc, 0xdb, 0xdc, 0xdd].includes(marker);

const hasPrefix = (bytes: Uint8Array, text: string) => [...text].every((character, index) => bytes[index] === character.charCodeAt(0));

const segment = (marker: number, payload: Uint8Array) => {
  const length = payload.length + 2;
  return Buffer.concat([Buffer.from([0xff, marker, length >> 8, length & 0xff]), payload]);
};

// The orientation tag (1 to 8) of an EXIF block; 1 (upright) if there is none or the block is damaged.
function exifOrientation(payload: Uint8Array): number {
  if (!hasPrefix(payload, 'Exif\0\0') || payload.length < 14) return 1;
  const tiff = Buffer.from(payload.subarray(6));
  const little = tiff[0] === 0x49;
  const read16 = (offset: number) => (little ? tiff.readUInt16LE(offset) : tiff.readUInt16BE(offset));
  const directory = little ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4);
  if (directory + 2 > tiff.length) return 1;
  const entries = read16(directory);
  for (let index = 0; index < entries; index += 1) {
    const entry = directory + 2 + 12 * index;
    if (entry + 12 > tiff.length) return 1;
    if (read16(entry) !== 0x0112) continue;
    const value = read16(entry + 8);
    return value >= 1 && value <= 8 ? value : 1;
  }
  return 1;
}

// An EXIF block that holds nothing but the orientation (big endian, one entry, no further directory).
const orientationSegment = (orientation: number) => segment(app1, Buffer.from([
  0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0,
]));

// The end of the entropy coded data that starts at `from`: the next marker that is neither a stuffed byte nor a
// restart marker.
function endOfScan(bytes: Uint8Array, from: number): number {
  for (let index = bytes.indexOf(0xff, from); index >= 0 && index + 1 < bytes.length; index = bytes.indexOf(0xff, index + 1)) {
    const next = bytes[index + 1]!;
    if (next !== 0 && next !== 0xff && !(next >= 0xd0 && next <= 0xd7)) return index;
  }
  return bytes.length;
}

// Null for anything that is not a JPEG with a frame header and image data.
export function cleanJpeg(bytes: Uint8Array): CleanJpeg | null {
  if (bytes[0] !== 0xff || bytes[1] !== soi) return null;
  const parts: Uint8Array[] = [];
  let orientation = 1;
  let size: { width: number; height: number } | null = null;
  let hasScan = false;
  let index = 2;

  while (index < bytes.length) {
    if (bytes[index] !== 0xff) return null;
    // Any number of fill bytes may precede a marker.
    while (bytes[index + 1] === 0xff) index += 1;
    const marker = bytes[index + 1];
    if (marker === undefined || marker === eoi) break;
    // Markers without a length, which carry nothing to keep.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= soi)) { index += 2; continue; }

    const length = (bytes[index + 2]! << 8) | bytes[index + 3]!;
    const end = index + 2 + length;
    if (!(length >= 2) || end > bytes.length) return null;
    const payload = bytes.subarray(index + 4, end);

    if (marker === sos) {
      const next = endOfScan(bytes, end);
      parts.push(bytes.subarray(index, next));
      hasScan = true;
      index = next;
      continue;
    }
    if (isFrame(marker) && payload.length >= 5) {
      size = { height: (payload[1]! << 8) | payload[2]!, width: (payload[3]! << 8) | payload[4]! };
    }
    if (marker === app1 && orientation === 1) orientation = exifOrientation(payload);

    if (isDecoderSegment(marker)
      || (marker === app2 && hasPrefix(payload, 'ICC_PROFILE\0'))
      || (marker === app14 && hasPrefix(payload, 'Adobe'))) {
      parts.push(bytes.subarray(index, end));
    } else if (marker === app0 && hasPrefix(payload, 'JFIF\0') && payload.length >= 14) {
      // Without the thumbnail, which is a picture of its own.
      parts.push(segment(app0, Buffer.concat([payload.subarray(0, 12), Buffer.from([0, 0])])));
    }
    index = end;
  }

  if (!hasScan || !size || size.width === 0 || size.height === 0) return null;
  const result = Buffer.concat([
    Buffer.from([0xff, soi]),
    ...(orientation === 1 ? [] : [orientationSegment(orientation)]),
    ...parts,
    Buffer.from([0xff, eoi]),
  ]);
  // Orientations 5 to 8 turn the picture by a quarter.
  return orientation >= 5 ? { bytes: result, width: size.height, height: size.width } : { bytes: result, ...size };
}

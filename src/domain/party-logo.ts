export const maximumLogoBytes = 1024 * 1024;
export type LogoType = 'image/png' | 'image/jpeg' | 'image/webp';

const startsWith = (bytes: Uint8Array, signature: readonly number[], offset = 0) =>
  signature.every((byte, index) => bytes[offset + index] === byte);

// What the bytes are, not what the upload claims: only the three raster formats count, never SVG.
function sniffLogoType(bytes: Uint8Array): LogoType | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  // "RIFF", four bytes of length, "WEBP"
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
  return null;
}

export type LogoCheck = { type: LogoType } | { error: 'empty' | 'too-large' | 'unsupported' };

export function checkLogo(bytes: Uint8Array): LogoCheck {
  if (bytes.length === 0) return { error: 'empty' };
  if (bytes.length > maximumLogoBytes) return { error: 'too-large' };
  const type = sniffLogoType(bytes);
  return type ? { type } : { error: 'unsupported' };
}

// The version is part of the address so that browsers can keep each image for good.
export const logoAddress = (version: number) => `/logo?v=${version}`;

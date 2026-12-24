import { sniffImageType } from './image-file';

export const maximumLogoBytes = 1024 * 1024;
export type LogoType = 'image/png' | 'image/jpeg' | 'image/webp';

// What the bytes are, not what the upload claims: only these raster formats count, never SVG.
function sniffLogoType(bytes: Uint8Array): LogoType | null {
  const type = sniffImageType(bytes);
  return type === 'image/gif' ? null : type;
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

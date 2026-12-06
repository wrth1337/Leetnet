// Content-Disposition for a download under its display name. Old clients read the ASCII fallback,
// current ones `filename*` (RFC 6266 and RFC 8187), which keeps umlauts and every other character.

const asciiFallback = (name: string) => name.replace(/[^\x20-\x7e]|["\\]/gu, '_');

// encodeURIComponent leaves ' ( ) * unescaped, which RFC 8187 does not allow.
const encodeExtended = (name: string) =>
  encodeURIComponent(name).replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);

export const attachmentDisposition = (name: string) =>
  `attachment; filename="${asciiFallback(name)}"; filename*=UTF-8''${encodeExtended(name)}`;

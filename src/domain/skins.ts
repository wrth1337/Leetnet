// The skin registry. Each id needs a stylesheet src/ui/skins/<id>.css.
export const skins = [
  { id: 'catppuccin-mocha', label: 'Catppuccin Mocha' },
  { id: 'cs16', label: 'CS 1.6' },
  { id: 'mmo', label: 'MMO' },
  { id: 'rts', label: 'RTS' },
] as const;

export type SkinId = typeof skins[number]['id'];

export const defaultSkin: SkinId = 'catppuccin-mocha';

export function isSkinId(value: unknown): value is SkinId {
  return skins.some((skin) => skin.id === value);
}

// A stored skin that no longer exists falls back to the default.
export function resolveSkin(stored: string | null | undefined): SkinId {
  return isSkinId(stored) ? stored : defaultSkin;
}

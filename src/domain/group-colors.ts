// The fixed palette of group colours. The database stores the id (db/migrations/V023__group_color.sql lists the
// same ones); each skin maps it to its own colours.
export const groupColors = [
  { id: 'neutral', label: 'Neutral' },
  { id: 'red', label: 'Rot' },
  { id: 'orange', label: 'Orange' },
  { id: 'yellow', label: 'Gelb' },
  { id: 'green', label: 'Grün' },
  { id: 'teal', label: 'Türkis' },
  { id: 'blue', label: 'Blau' },
  { id: 'purple', label: 'Lila' },
  { id: 'pink', label: 'Pink' },
] as const;

export type GroupColor = typeof groupColors[number]['id'];

export const defaultGroupColor: GroupColor = 'neutral';

export function isGroupColor(value: unknown): value is GroupColor {
  return groupColors.some((color) => color.id === value);
}

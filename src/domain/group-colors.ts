// The fixed palette of group colours. The database stores the id (db/migrations/V023__group_color.sql lists the
// same ones); each skin maps it to its own colours and the text module `common` names them.
export const groupColors = [
  { id: 'neutral' },
  { id: 'red' },
  { id: 'orange' },
  { id: 'yellow' },
  { id: 'green' },
  { id: 'teal' },
  { id: 'blue' },
  { id: 'purple' },
  { id: 'pink' },
] as const;

export type GroupColor = typeof groupColors[number]['id'];

export const defaultGroupColor: GroupColor = 'neutral';

export function isGroupColor(value: unknown): value is GroupColor {
  return groupColors.some((color) => color.id === value);
}

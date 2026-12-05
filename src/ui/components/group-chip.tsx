// A group, in its colour and always with its name: the colour never carries the information alone.
import type { ComponentProps, ReactNode } from 'react';
import type { GroupColor } from '@/domain/group-colors';
import { Chip } from '@/ui/components/chip';

// As an entry of a `Chips` list.
export function GroupChip(props: Omit<ComponentProps<typeof Chip>, 'color'> & { color: GroupColor }) {
  return <Chip {...props} />;
}

// On its own, such as in a table head or a list row.
export function GroupTag({ color, children }: { color: GroupColor; children: ReactNode }) {
  return <span className="chip" data-color={color}>{children}</span>;
}

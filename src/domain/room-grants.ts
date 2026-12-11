import type { Language } from './i18n/languages';
import { textsFor } from './i18n/texts';

// The access one group can have to one room; write includes read.
export const roomAccessKeys = ['none', 'read', 'write'] as const;

export type RoomAccess = (typeof roomAccessKeys)[number];

export const isRoomAccess = (value: unknown): value is RoomAccess => roomAccessKeys.includes(value as RoomAccess);

export const roomAccessLabel = (language: Language, access: RoomAccess) => textsFor(language).adminContent.rooms.access[access];

export const roomAccessLevels = (language: Language) => roomAccessKeys.map((key) => ({ key, label: roomAccessLabel(language, key) }));

type GrantedRoom = {
  id: string;
  name: string;
  grants: readonly { groupId: string; access: Exclude<RoomAccess, 'none'> }[];
};

// The rooms one group has a grant for, in the order of `rooms`.
export function roomGrantsOfGroup(rooms: readonly GrantedRoom[], groupId: string) {
  return rooms.flatMap(({ id, name, grants }) => {
    const access = grants.find((grant) => grant.groupId === groupId)?.access;
    return access ? [{ id, name, access }] : [];
  });
}

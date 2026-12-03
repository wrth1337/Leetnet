// The access one group can have to one room; write includes read.
export const roomAccessLevels = [
  { key: 'none', label: 'Kein Zugriff' },
  { key: 'read', label: 'Lesen' },
  { key: 'write', label: 'Schreiben' },
] as const;

export type RoomAccess = (typeof roomAccessLevels)[number]['key'];

export const isRoomAccess = (value: unknown): value is RoomAccess => roomAccessLevels.some((level) => level.key === value);

export const roomAccessLabel = (access: RoomAccess) => roomAccessLevels.find((level) => level.key === access)!.label;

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

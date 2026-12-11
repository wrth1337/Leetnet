// Room names follow the same rules as group names; the database limits both to 80 characters.
import { languages, type Language } from './i18n/languages';
import { textsFor } from './i18n/texts';

export { maximumGroupNameLength as maximumRoomNameLength, normalizeGroupName as normalizeRoomName } from './group-name';

// The system room is shown under the name of the language, whatever name is stored for it.
export const roomLabel = (language: Language, room: { name: string; isSystem: boolean }) =>
  room.isSystem ? textsFor(language).common.systemRoomName : room.name;

// The name of the system room in every language is taken for good: another room with it would be taken for the
// system room. Case does not matter.
export function isReservedRoomName(name: string): boolean {
  const lower = name.toLocaleLowerCase('en');
  return languages.some((language) => textsFor(language).common.systemRoomName.toLocaleLowerCase('en') === lower);
}

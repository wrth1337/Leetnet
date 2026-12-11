import { languages, localeOf, type Language } from './i18n/languages';
import { textsFor } from './i18n/texts';
import { characterCount } from './text';

export const maximumGroupNameLength = 80;

export function normalizeGroupName(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const name = input.trim();
  if (!name || name.includes('\0') || characterCount(name) > maximumGroupNameLength) return null;
  return name;
}

// The two default groups. While nobody renamed one, it shows the name of its language instead of the stored one.
export type DefaultGroupName = 'admin' | 'participants';

type Labelled = { name: string; defaultName: DefaultGroupName | null };

const defaultNames = (language: Language) => textsFor(language).common.defaultGroupNames;

// The name to show: a default group under the name of this language, every other group as it is stored.
export const groupLabel = (language: Language, group: Labelled) =>
  group.defaultName === null ? group.name : defaultNames(language)[group.defaultName];

// The names a default group has in every language.
export const defaultGroupLabelNames = (name: DefaultGroupName) => languages.map((language) => defaultNames(language)[name]);

// The groups under their shown names, in the order of those names.
export function labelGroups<T extends Labelled>(language: Language, groups: readonly T[]): T[] {
  const collator = new Intl.Collator(localeOf(language), { sensitivity: 'base', numeric: true });
  return groups.map((group) => ({ ...group, name: groupLabel(language, group) }))
    .sort((first, second) => collator.compare(first.name, second.name));
}

// The default names of every language are taken for good: a group with one of them would be taken for the default
// group in one language. Case does not matter.
export function isReservedGroupName(name: string): boolean {
  const lower = name.toLocaleLowerCase('en');
  return languages.some((language) => Object.values(defaultNames(language)).some((reserved) => reserved.toLocaleLowerCase('en') === lower));
}

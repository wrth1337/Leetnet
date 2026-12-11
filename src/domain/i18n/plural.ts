import { localeOf, type Language } from './languages';

const rules = new Map<Language, Intl.PluralRules>();

// German and English both know "one" and "other".
export function plural<Form>(language: Language, count: number, forms: { one: Form; other: Form }): Form {
  let rule = rules.get(language);
  if (!rule) rules.set(language, rule = new Intl.PluralRules(localeOf(language)));
  return rule.select(count) === 'one' ? forms.one : forms.other;
}

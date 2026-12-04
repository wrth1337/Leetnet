'use client';

import { DisclosureMenu } from '@/ui/components/disclosure-menu';

// A filter as a ghost button that names the current choice, e.g. "Status: Alle", with the choices in a menu.
export function FilterMenu<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <DisclosureMenu floating className="filter-menu" buttonClassName="button button-ghost button-sm"
      label={`${label}: ${options.find((option) => option.value === value)?.label ?? ''}`}>
      {options.map((option) => (
        <li key={option.value}>
          <button type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>{option.label}</button>
        </li>
      ))}
    </DisclosureMenu>
  );
}

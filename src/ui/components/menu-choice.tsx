'use client';

import { useId } from 'react';
import { CheckIcon, ChevronRightIcon } from '@/ui/icons';

type MenuOption<Value extends string> = { value: Value; label: string; lang?: string };

type Choice<Value extends string> = {
  // Names the radio list for assistive technology.
  groupLabel: string;
  options: readonly MenuOption<Value>[];
  value: Value;
  onChoose: (value: Value) => void;
};

// A radio list among the items of a menu (disclosure-menu.tsx).
export function MenuOptions<Value extends string>({ id, groupLabel, options, value, onChoose }: Choice<Value> & { id?: string }) {
  return (
    <ul id={id} className="menu-choice-options" role="radiogroup" aria-label={groupLabel}>
      {options.map((option) => (
        <li key={option.value} role="none">
          <button type="button" role="radio" aria-checked={option.value === value} lang={option.lang} onClick={() => onChoose(option.value)}>
            <span>{option.label}</span>
            {option.value === value && <CheckIcon />}
          </button>
        </li>
      ))}
    </ul>
  );
}

// "Name: value" in a menu; its radio list opens below it and keeps the menu open.
export function MenuChoiceEntry<Value extends string>({ label, open, onToggle, ...choice }: Choice<Value> & {
  label: string;
  open: boolean;
  onToggle: () => void;
}) {
  const listId = useId();
  return (
    <li>
      <button type="button" className="menu-choice-entry" data-keep-open aria-expanded={open} aria-controls={listId} onClick={onToggle}>
        <span>{label}</span>
        <ChevronRightIcon />
      </button>
      {open && <MenuOptions id={listId} {...choice} />}
    </li>
  );
}

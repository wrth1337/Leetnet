'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { useTexts } from '@/ui/i18n/language-provider';
import { CheckIcon, ChevronDownIcon } from '@/ui/icons';

export type SelectOption = { value: string; label: string };

// A select with the look of the design system. The button holds the focus; the open list is
// operated with the arrow keys, Home/End, Enter/Space, Escape and by typing the first letters.
// With `name` a hidden field carries the value in forms.
export function Select({ id, label, options, value, onChange, name, disabled, help, reportUnchanged = false }: {
  id: string;
  label: string;
  options: readonly SelectOption[];
  value: string;
  onChange: (value: string) => void;
  name?: string;
  disabled?: boolean;
  help?: string;
  // Calls onChange also when the option already shown is chosen.
  reportUnchanged?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const texts = useTexts().common;
  const listId = useId();
  const list = useRef<HTMLUListElement>(null);
  const [placement, setPlacement] = useState<CSSProperties>();
  const selected = options.findIndex((option) => option.value === value);
  const current = options[selected];

  // A dialog clips what overflows it, so there the list is placed against the window: below the button,
  // or above it where only that fits. Scrolling or resizing would leave it behind and closes it.
  useLayoutEffect(() => {
    const trigger = button.current;
    const dialog = root.current?.closest('dialog');
    if (!open || !trigger || !dialog || !list.current) return;
    const { top, bottom, left, width } = trigger.getBoundingClientRect();
    const height = list.current.offsetHeight;
    const above = bottom + height > window.innerHeight && top >= height;
    setPlacement({ position: 'fixed', top: above ? top - height : bottom, left, width, right: 'auto' });
    const close = () => setOpen(false);
    dialog.addEventListener('scroll', close);
    window.addEventListener('resize', close);
    return () => {
      dialog.removeEventListener('scroll', close);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, listId]);

  useEffect(() => {
    if (!open) return;
    function closeOnOutsidePointer(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [open]);

  function openAt(index: number) {
    setActive(Math.max(index, 0));
    setOpen(true);
  }

  function choose(index: number) {
    const option = options[index];
    if (option && (reportUnchanged || option.value !== value)) onChange(option.value);
    setOpen(false);
  }

  // The next option whose label starts with what was typed within the last half second.
  function findTyped(key: string, from: number) {
    const now = Date.now();
    const text = (now - typed.current.at < 500 ? typed.current.text : '') + key.toLocaleLowerCase('de');
    typed.current = { text, at: now };
    const start = text.length === 1 ? from + 1 : from;
    for (let step = 0; step < options.length; step += 1) {
      const index = (start + step + options.length) % options.length;
      if (options[index]!.label.toLocaleLowerCase('de').startsWith(text)) return index;
    }
    return -1;
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (disabled) return;
    if (event.key === 'Escape') {
      if (!open) return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      return;
    }
    if (event.key === 'Tab') {
      if (open) choose(active);
      return;
    }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' '].includes(event.key)) {
      event.preventDefault();
      if (!open) {
        openAt(event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 : selected);
      } else if (event.key === 'Enter' || event.key === ' ') {
        choose(active);
      } else {
        setActive(event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
          : Math.min(Math.max(active + (event.key === 'ArrowDown' ? 1 : -1), 0), options.length - 1));
      }
      return;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const index = findTyped(event.key, open ? active : selected);
      if (index < 0) return;
      if (open) setActive(index);
      else openAt(index);
    }
  }

  return (
    <div ref={root} className="form-field select">
      <span id={`${id}-label`} className="form-label">{label}</span>
      <div className="select-anchor">
        <button ref={button} id={id} type="button" className="form-input select-button" disabled={disabled}
          role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={listId} aria-labelledby={`${id}-label`}
          aria-describedby={help ? `${id}-help` : undefined}
          aria-activedescendant={open ? `${listId}-${active}` : undefined}
          onClick={() => (open ? setOpen(false) : openAt(selected))}
          onKeyDown={handleKeyDown}
          onBlur={() => setOpen(false)}>
          <span className="select-value">{current?.label ?? texts.choose}</span>
          <ChevronDownIcon />
        </button>
        <ul ref={list} style={placement} id={listId} className="menu select-list" role="listbox" aria-labelledby={`${id}-label`} hidden={!open}
          // Keeps the focus on the button, also when the list's scrollbar is used.
          onMouseDown={(event) => event.preventDefault()}>
          {options.map((option, index) => (
            <li key={option.value} id={`${listId}-${index}`} role="option" className="select-option"
              aria-selected={option.value === value} data-active={index === active || undefined}
              onClick={() => { choose(index); button.current?.focus(); }}>
              <span>{option.label}</span>
              {option.value === value && <CheckIcon />}
            </li>
          ))}
        </ul>
      </div>
      {help && <p id={`${id}-help`} className="form-help">{help}</p>}
      {name && <input type="hidden" name={name} value={value} />}
    </div>
  );
}

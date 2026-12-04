'use client';

import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';

// Views of one resource switched in place. Only the selected tab is in the tab order;
// the arrow keys, Home and End move between them and show the panel at once.
export function Tabs<T extends string>({ label, tabs, value, onChange }: {
  label: string;
  tabs: readonly { value: T; label: string; content: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const id = useId();

  function handleKeyDown(event: KeyboardEvent) {
    const index = tabs.findIndex((tab) => tab.value === value);
    const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length
      : event.key === 'ArrowLeft' ? (index - 1 + tabs.length) % tabs.length
        : event.key === 'Home' ? 0
          : event.key === 'End' ? tabs.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    onChange(tabs[next]!.value);
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  }

  return (
    <div className="tabs">
      <div ref={list} className="tab-list" role="tablist" aria-label={label} onKeyDown={handleKeyDown}>
        {tabs.map((tab) => (
          <button key={tab.value} id={`${id}-${tab.value}`} type="button" role="tab" className="tab"
            aria-selected={tab.value === value} aria-controls={`${id}-${tab.value}-panel`} tabIndex={tab.value === value ? 0 : -1}
            onClick={() => onChange(tab.value)}>
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab) => (
        <div key={tab.value} id={`${id}-${tab.value}-panel`} role="tabpanel" className="tab-panel" tabIndex={0}
          aria-labelledby={`${id}-${tab.value}`} hidden={tab.value !== value}>
          {tab.content}
        </div>
      ))}
    </div>
  );
}

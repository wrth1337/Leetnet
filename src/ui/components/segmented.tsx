'use client';

// One of a few choices shown side by side, e.g. "Schreiben" and "Vorschau". An option with a short label can
// carry its full name for screen readers, with the language of that name.
export function Segmented<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: readonly { value: T; label: string; accessibleName?: string; lang?: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" className="segmented-option" aria-pressed={option.value === value}
          aria-label={option.accessibleName} lang={option.lang} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

'use client';

import { useId } from 'react';

// An on/off setting that takes effect as a switch. With `name` a hidden field carries the state in forms.
export function Switch({ label, checked, onChange, disabled, name, hideLabel, describedBy }: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  name?: string;
  // Where the row around the switch already shows its label.
  hideLabel?: boolean;
  describedBy?: string;
}) {
  const labelId = useId();
  return (
    <span className="switch-field">
      <button type="button" role="switch" className="switch" aria-checked={checked} aria-labelledby={labelId} aria-describedby={describedBy}
        disabled={disabled}
        onClick={() => onChange(!checked)}>
        <span className="switch-thumb" aria-hidden="true" />
      </button>
      <span id={labelId} className={hideLabel ? 'visually-hidden' : 'switch-label'} onClick={() => { if (!disabled) onChange(!checked); }}>{label}</span>
      {name && <input type="hidden" name={name} value={checked ? 'on' : 'off'} />}
    </span>
  );
}

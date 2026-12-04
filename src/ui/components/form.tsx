import type { ComponentProps, ReactNode } from 'react';
import { ErrorIcon } from '@/ui/icons';

type FormFieldProps = ComponentProps<'input'> & {
  id: string;
  label: string;
  // For fields whose placeholder repeats the label, e.g. a search field; screen readers still get the label.
  hideLabel?: boolean;
  help?: ReactNode;
  // A message about this field; it marks the field invalid and is announced with it.
  error?: ReactNode;
};

export function FormField({ id, label, hideLabel, help, error, ...inputProps }: FormFieldProps) {
  const described = [help ? `${id}-help` : undefined, error ? `${id}-error` : undefined, inputProps['aria-describedby']]
    .filter(Boolean).join(' ') || undefined;
  return (
    <div className="form-field">
      <label htmlFor={id} className={hideLabel ? 'visually-hidden' : undefined}>{label}</label>
      <input className="form-input" id={id} {...inputProps} aria-invalid={error ? true : inputProps['aria-invalid']} aria-describedby={described} />
      {help && <p id={`${id}-help`} className="form-help">{help}</p>}
      {error && <p id={`${id}-error`} className="form-error"><ErrorIcon /><span>{error}</span></p>}
    </div>
  );
}

import type { ComponentProps } from 'react';
import { Tooltip } from '@/ui/components/tooltip';

type FormFieldProps = ComponentProps<'input'> & {
  id: string;
  label: string;
  // For fields whose placeholder repeats the label, e.g. a search field; screen readers still get the label.
  hideLabel?: boolean;
};

export function FormField({ id, label, hideLabel, ...inputProps }: FormFieldProps) {
  return (
    <div className="form-field">
      <label htmlFor={id} className={hideLabel ? 'visually-hidden' : undefined}>{label}</label>
      <input className="form-input" id={id} {...inputProps} />
    </div>
  );
}

// Small square button with an SVG icon; the accessible name comes from `label`
// and the tooltip shows the same text on hover and keyboard focus.
export function IconButton({ label, danger, children, ...buttonProps }: ComponentProps<'button'> & { label: string; danger?: boolean }) {
  return (
    <Tooltip label={label}>
      <button className={`button icon-button${danger ? ' button-danger' : ''}`} type="button" aria-label={label} {...buttonProps}>
        {children}
      </button>
    </Tooltip>
  );
}

// The same for a link, e.g. to an editor page.
export function IconLink({ label, children, ...linkProps }: ComponentProps<'a'> & { label: string }) {
  return (
    <Tooltip label={label}>
      <a className="button icon-button" aria-label={label} {...linkProps}>
        {children}
      </a>
    </Tooltip>
  );
}

// `primary` marks the main action of a form, `danger` destructive actions such as deleting; the skin colours them.
export function Button({ primary, danger, children, ...buttonProps }: ComponentProps<'button'> & { primary?: boolean; danger?: boolean }) {
  const className = `button${primary ? ' button-primary' : ''}${danger ? ' button-danger' : ''}`;
  return <button className={className} {...buttonProps}>{children}</button>;
}

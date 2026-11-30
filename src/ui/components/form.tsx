import type { ComponentProps } from 'react';

type FormFieldProps = ComponentProps<'input'> & {
  id: string;
  label: string;
};

export function FormField({ id, label, ...inputProps }: FormFieldProps) {
  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      <input className="form-input" id={id} {...inputProps} />
    </div>
  );
}

export function Button({ children, ...buttonProps }: ComponentProps<'button'>) {
  return <button className="button" {...buttonProps}>{children}</button>;
}

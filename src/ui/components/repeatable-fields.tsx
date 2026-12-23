'use client';

import { Button, IconButton } from '@/ui/components/button';
import { FormField } from '@/ui/components/form';
import { CloseIcon } from '@/ui/icons';

// A list of text fields of which the user decides how many there are, between `min` and `max`: one labelled field per
// value, a remove button from the `min`+1th field on and an "add" button below. Used for the answers of a poll.
export function RepeatableFields({ id, legend, help, values, onChange, min, max, maxLength, label, removeLabel, addLabel }: {
  id: string;
  legend: string;
  help?: string;
  values: readonly string[];
  onChange: (values: string[]) => void;
  min: number;
  max: number;
  maxLength: number;
  label: (number: number) => string;
  removeLabel: (number: number) => string;
  addLabel: string;
}) {
  return (
    <fieldset className="repeatable-fields" aria-describedby={help ? `${id}-help` : undefined}>
      <legend>{legend}</legend>
      <ul className="repeatable-list">
        {values.map((value, index) => (
          // The position is the identity: a field has no data of its own besides its text.
          <li key={index} className="repeatable-row">
            <FormField id={`${id}-${index}`} label={label(index + 1)} hideLabel type="text" value={value} maxLength={maxLength}
              placeholder={label(index + 1)} onChange={(event) => onChange(values.map((current, at) => (at === index ? event.target.value : current)))} />
            {values.length > min && (
              <IconButton label={removeLabel(index + 1)} variant="ghost" onClick={() => onChange(values.filter((_, at) => at !== index))}>
                <CloseIcon />
              </IconButton>
            )}
          </li>
        ))}
      </ul>
      {values.length < max && <Button type="button" size="sm" onClick={() => onChange([...values, ''])}>{addLabel}</Button>}
      {help && <p id={`${id}-help`} className="form-help">{help}</p>}
    </fieldset>
  );
}

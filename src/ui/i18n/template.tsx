import { Fragment, type ReactNode } from 'react';

// A text with places for names, "{0} left {1}": each value is set bold, as in the questions of the dialogs. The
// order of the places differs between the languages, which is why the text carries them.
export function boldValues(template: string, ...values: string[]): ReactNode {
  return template.split(/(\{\d+\})/).map((part, index) => {
    const place = /^\{(\d+)\}$/.exec(part);
    return place ? <strong key={index}>{values[Number(place[1])]}</strong> : <Fragment key={index}>{part}</Fragment>;
  });
}

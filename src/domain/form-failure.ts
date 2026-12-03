// A form sent without JavaScript returns to its page with one of these codes in the address, never with free text.
export const formFailureCodes = ['forbidden', 'not-found', 'conflict', 'invalid', 'failed'] as const;

export type FormFailureCode = (typeof formFailureCodes)[number];

const codesByStatus: Partial<Record<number, FormFailureCode>> = {
  400: 'invalid', 403: 'forbidden', 404: 'not-found', 409: 'conflict', 422: 'invalid',
};

export const formFailureOf = (status: number): FormFailureCode => codesByStatus[status] ?? 'failed';

export const parseFormFailure = (value: unknown) => formFailureCodes.find((code) => code === value);

// `back` is a path of this app, optionally with an anchor; the code goes in front of the anchor.
export function formFailureLocation(back: string, status: number) {
  const [path, anchor] = back.split('#', 2);
  const separator = path!.includes('?') ? '&' : '?';
  return `${path}${separator}error=${formFailureOf(status)}${anchor === undefined ? '' : `#${anchor}`}`;
}

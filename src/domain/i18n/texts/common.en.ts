import type { common as source } from './common.de';

export const common: typeof source = {
  skipToContent: 'Skip to content',
  unavailablePartyName: 'LAN name unavailable',
  copy: 'Copy',
  copied: 'Copied.',
  copyByHand: 'Please select the text and copy it with Ctrl+C.',
  closeMessage: 'Close message',
  messages: 'Notices',
  rowActions: (name) => `Actions: ${name}`,
  cancel: 'Cancel',
  invalidRequest: 'Invalid request.',
  signInUnavailable: 'Signing in is not available right now.',
  signInRequired: 'Please sign in.',
  unreachable: 'The server cannot be reached. Try again.',
  requestFailed: 'The request failed.',
  changeFailed: 'The change could not be saved. Try again.',

  defaultGroupNames: { admin: 'Admin', participants: 'Participants' },
  close: 'Close',
  back: 'Back',
  loading: 'Loading …',
  breadcrumb: 'Breadcrumb',
  detailsOf: (title: string) => `Details: ${title}`,
  choose: 'Please choose',
  colorLegend: 'Colour',
  groupColors: {
    neutral: 'Neutral', red: 'Red', orange: 'Orange', yellow: 'Yellow', green: 'Green', teal: 'Teal', blue: 'Blue',
    purple: 'Purple', pink: 'Pink',
  },
  formFailures: {
    forbidden: 'You do not have permission for this. Nothing was changed.',
    'not-found': 'The entry no longer exists. Reload the page.',
    conflict: 'This no longer matches the current state. Reload the page and try again.',
    invalid: 'The input was invalid. Nothing was changed.',
    failed: 'The change could not be saved. Try again.',
  },
};

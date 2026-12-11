import type { status as source } from './status.de';

export const status: typeof source = {
  backHome: 'Back to the home page',
  forbidden: {
    title: 'No access',
    message: 'You do not have access to this page. If you need it, ask the organizers.',
  },
  notFound: {
    title: 'Page not found',
    tabTitle: 'Not found',
    message: 'There is nothing at this address. The content may have been deleted or moved.',
  },
  serverError: {
    title: 'Server error',
    message: 'Something went wrong while loading this page. Try again.',
    retry: 'Try again',
  },
};

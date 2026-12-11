// Browser titles of the status pages; the root layout appends the LAN party name.
import { currentTexts } from '@/app/language-http';

export const forbiddenTitle = async () => (await currentTexts()).status.forbidden.title;
export const notFoundTitle = async () => (await currentTexts()).status.notFound.tabTitle;

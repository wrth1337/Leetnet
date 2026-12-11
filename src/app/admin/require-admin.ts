import type { Metadata } from 'next';
import { forbidden } from 'next/navigation';
import { currentAccount, requireAccount } from '@/app/auth-http';
import { currentTexts } from '@/app/language-http';
import { forbiddenTitle } from '@/app/status-titles';
import type { Texts } from '@/domain/i18n/texts';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';

const mayAdminister = (account: Parameters<typeof canPerformGlobalAction>[0]) =>
  canPerformGlobalAction(account, adminDashboardAction);

// Every admin page calls this itself; the layout does not stand in for the check.
export async function requireAdmin() {
  const account = await requireAccount();
  if (!mayAdminister(account)) forbidden();
  return account;
}

// The browser title of an admin page; without access it names the page that is shown instead.
// A title that depends on data or on the language is a function, so that nothing is read without access.
export async function adminMetadata(title: string | ((texts: Texts) => string | Promise<string>)): Promise<Metadata> {
  const account = await currentAccount();
  if (!account) return {};
  if (!mayAdminister(account)) return { title: await forbiddenTitle() };
  return { title: typeof title === 'string' ? title : await title(await currentTexts()) };
}

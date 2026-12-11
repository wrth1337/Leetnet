// Switches the language, signed in or not. The cookie is set in both cases, so that the sign-in page keeps the
// language after signing out.
import { NextResponse, type NextRequest } from 'next/server';
import { currentAccount } from '@/app/auth-http';
import { currentTexts, setLanguageCookie } from '@/app/language-http';
import { answer, readForm, rejectForeignOrigin } from '@/app/route-http';
import { isLanguage } from '@/domain/i18n/languages';
import { changeLanguage } from '@/server/accounts/settings';

export async function POST(request: NextRequest) {
  const foreign = rejectForeignOrigin(request);
  if (foreign) return foreign;

  const texts = await currentTexts();
  const language = (await readForm(request))?.get('language');
  if (!isLanguage(language)) return answer({ error: texts.language.unknown }, 422);

  try {
    const account = await currentAccount();
    // A session that cannot be read must not look like a choice that was saved.
    if (account === undefined) return answer({ error: texts.language.saveFailed }, 503);
    if (account && await changeLanguage(account.id, language) === 'invalid') {
      return answer({ error: texts.language.saveFailed }, 409);
    }
  } catch (error) {
    console.error('Could not change the language:', error);
    return answer({ error: texts.language.saveFailed }, 500);
  }
  const response = NextResponse.json({ language }, { headers: { 'Cache-Control': 'no-store' } });
  setLanguageCookie(response, request, language);
  return response;
}

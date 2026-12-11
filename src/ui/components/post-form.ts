import { isLanguage } from '@/domain/i18n/languages';
import { textsFor } from '@/domain/i18n/texts';

// `unreachable`: no answer arrived, so the request may or may not have been carried out.
export type PostResult = { ok: boolean; unreachable?: boolean; data: { error?: string; reason?: string; [key: string]: unknown } };

// Posts a form to a JSON endpoint and returns its JSON; network and parse errors become a message in the language
// of the page (the root layout sets it on <html>).
export async function postForm(url: string, body: FormData): Promise<PostResult> {
  try {
    const response = await fetch(url, { method: 'POST', body });
    return { ok: response.ok, data: await response.json() };
  } catch {
    return { ok: false, unreachable: true, data: { error: textsFor(pageLanguage()).common.unreachable } };
  }
}

const pageLanguage = () => (isLanguage(document.documentElement.lang) ? document.documentElement.lang : 'de');

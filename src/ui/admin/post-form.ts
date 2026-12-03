export type PostResult = { ok: boolean; data: { error?: string; reason?: string; [key: string]: unknown } };

// Posts a form to a JSON endpoint and returns its JSON; network and parse errors become a German message.
export async function postForm(url: string, body: FormData): Promise<PostResult> {
  try {
    const response = await fetch(url, { method: 'POST', body });
    return { ok: response.ok, data: await response.json() };
  } catch {
    return { ok: false, data: { error: 'Der Server ist nicht erreichbar. Versuche es erneut.' } };
  }
}

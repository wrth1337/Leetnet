// Which web addresses are the permanent address of a file in this app, and what a reader's card of one shows.
// Shared by server and browser.
import { isEntityId } from './entity-id';
import { splitLinks } from './links';

// Per reader: name, size and category only reach accounts that may download the file.
export type FileCard =
  | { state: 'available'; name: string; sizeBytes: number; category: string }
  | { state: 'forbidden' }
  | { state: 'missing' };

// How many files one request may ask about.
export const fileCardsPerRequest = 100;

// The file id, if the address is /files/<id> under `host`, the name the reader reaches the app by. A path of
// the same shape on another host is a foreign link and stays one.
export function fileLinkId(address: string, host: string): string | null {
  if (!URL.canParse(address)) return null;
  const url = new URL(address);
  if (url.host !== host) return null;
  const id = /^\/files\/(\d+)$/.exec(url.pathname)?.[1];
  return id && isEntityId(id) ? id : null;
}

// The files a text links to, each once, in the order of their first link. `linkOnly`: the text is nothing
// but links to one file, so the card can stand in for it.
export function linkedFiles(text: string, host: string): { ids: string[]; linkOnly: boolean } {
  const ids = new Set<string>();
  let other = false;
  for (const segment of splitLinks(text)) {
    const id = segment.href ? fileLinkId(segment.href, host) : null;
    if (id) ids.add(id);
    else if (segment.text.trim()) other = true;
  }
  return { ids: [...ids], linkOnly: !other && ids.size === 1 };
}

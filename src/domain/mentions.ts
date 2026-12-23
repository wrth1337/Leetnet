// Mentions in room messages: which of the accounts a client names the server accepts, and where the text of a stored
// message names them. Shared by server and browser.
import { canAccessChat, type ChatTarget } from './chat-permissions';
import { isEntityId } from './entity-id';

// The most accounts one message may mention; more are dropped.
export const maximumMentions = 20;

// An account a message mentions: `writtenAs` is its nickname as the text had it, `nickname` the current one.
export type Mention = { id: string; nickname: string; writtenAs: string };

// The account ids a client sent along with a message. Anything that is no list of ids is no mention at all.
export function readMentionIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is string => isEntityId(id)))].slice(0, maximumMentions);
}

const escapeForPattern = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// A name stands alone when no letter or digit touches it: "@Bob" is not in "@Bobby" nor in "mail@Bob".
const before = '(?<![\\p{L}\\p{N}])';
const after = '(?![\\p{L}\\p{N}])';

const mentionPattern = (names: readonly string[]) =>
  new RegExp(`${before}@(${[...names].sort((a, b) => b.length - a.length).map(escapeForPattern).join('|')})${after}`, 'gu');

function isMentioned(text: string, name: string): boolean {
  return name !== '' && mentionPattern([name]).test(text);
}

// Which of these people a text may mention, by the nicknames in it. The server checks every id again.
export function guessMentionIds(text: string, people: readonly { id: string; nickname: string }[]): string[] {
  const byId = new Map(people.map((person) => [person.id, person.nickname]));
  return readMentionIds([...byId].filter(([, nickname]) => isMentioned(text, nickname)).map(([id]) => id));
}

export type MentionCandidate = Parameters<typeof canAccessChat>[0] & { id: string; nickname: string };

// Of the accounts the client named, those that stay: not the sender, allowed to read the room, and written in the
// text under their current nickname. Everything else is dropped without a word.
export function acceptMentions(
  text: string, senderId: string, room: ChatTarget, candidates: readonly MentionCandidate[],
): { accountId: string; writtenAs: string }[] {
  // Direct conversations have no mentions.
  if (room.kind !== 'room') return [];
  return candidates
    .filter((candidate) => candidate.id !== senderId && canAccessChat(candidate, room, 'read') && isMentioned(text, candidate.nickname))
    .map((candidate) => ({ accountId: candidate.id, writtenAs: candidate.nickname }));
}

export type MentionSegment = { text: string; mention?: Mention };

// The text in pieces: the places where it names a mentioned account stand apart. Names that are no longer found
// (the text is what was typed) stay plain text. The longest name wins where two start in the same place.
export function splitMentions(text: string, mentions: readonly Mention[]): MentionSegment[] {
  if (mentions.length === 0) return [{ text }];
  const byName = new Map(mentions.map((mention) => [mention.writtenAs, mention]));
  const segments: MentionSegment[] = [];
  let end = 0;
  for (const match of text.matchAll(mentionPattern([...byName.keys()]))) {
    if (match.index > end) segments.push({ text: text.slice(end, match.index) });
    segments.push({ text: match[0], mention: byName.get(match[1]!)! });
    end = match.index + match[0].length;
  }
  if (end < text.length) segments.push({ text: text.slice(end) });
  return segments;
}

// The `@` the caret stands behind, when a name is being typed there: it starts the text or follows white space and no
// white space lies between it and the caret. `query` is what stands after it.
export function mentionQueryAt(text: string, caret: number): { start: number; query: string } | null {
  const match = /(?:^|\s)@([^\s@]*)$/u.exec(text.slice(0, caret));
  if (!match) return null;
  return { start: caret - match[1]!.length - 1, query: match[1]! };
}

// The text with the typed `@query` replaced by the chosen nickname and a space; `caret` is where it ends.
export function insertMention(text: string, start: number, caret: number, nickname: string): { text: string; caret: number } {
  const inserted = `@${nickname} `;
  const rest = text.slice(caret).replace(/^ /, '');
  return { text: `${text.slice(0, start)}${inserted}${rest}`, caret: start + inserted.length };
}

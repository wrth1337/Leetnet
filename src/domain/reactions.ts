// Reactions to chat messages: the fixed choice and the shape the server hands to the browser. Shared by server and browser.

// 👍 ❤️ 😂 😮 😢 🎉, in the order of the bar. Spelled as escapes because ❤️ is two code points.
export const reactionEmojis = ['\u{1F44D}', '❤️', '\u{1F602}', '\u{1F62E}', '\u{1F622}', '\u{1F389}'] as const;

export type ReactionEmoji = (typeof reactionEmojis)[number];

export function isReactionEmoji(value: unknown): value is ReactionEmoji {
  return typeof value === 'string' && (reactionEmojis as readonly string[]).includes(value);
}

// One emoji of a message with the accounts that used it (current nicknames, earliest first). Chips are ordered by
// the first reaction, so a new one never shifts the others. A message without reactions has an empty list.
export type MessageReaction = { emoji: ReactionEmoji; accounts: { id: string; nickname: string }[] };

// Sending a message over the live connection; used by the open chat and by "Share in chat".
import type { Socket } from 'socket.io-client';
import { maximumMessageLength, type ChatMessage, type SendRejection } from '@/domain/chat-messages';
import type { Texts } from '@/domain/i18n/texts';
import type { ChatTargetRef } from '@/domain/chat-targets';

const confirmationTimeout = 10_000;

// Why the server refused. Other failures have no reason the sender could act on.
export function rejectionReason(texts: Texts['chat'], rejection: SendRejection | null | undefined): string | undefined {
  const { rejections } = texts;
  switch (rejection) {
    case 'forbidden': return rejections.forbidden;
    case 'not-found': return rejections.notFound;
    case 'too-long': return rejections.tooLong(maximumMessageLength);
    case 'feature-off': return rejections.featureOff;
    case 'rate-limited': return rejections.rateLimited;
    default: return undefined;
  }
}

// A version 4 UUID; crypto.randomUUID() is missing in browsers on a LAN served over http.
export function createClientMessageId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export type SendReply = { ok: true; message: ChatMessage } | { ok: false; error: SendRejection };

// Rejects if the server does not answer in time; repeating it with the same id stores the message only once.
// `mentions`: the ids of the accounts the text mentions; the server checks them against the text and the room.
export async function emitMessage(
  socket: Socket, chat: ChatTargetRef, clientMessageId: string, body: string, mentions: readonly string[] = [],
): Promise<SendReply> {
  return await socket.timeout(confirmationTimeout).emitWithAck('chat:send', { chat, clientMessageId, body, mentions }) as SendReply;
}

// The names of all Socket.IO rooms ("channels"), so joining and publishing cannot drift apart.
// Direct conversations have none: their messages go to the account channels of the two participants.
export const roomChannel = (roomId: string) => `chat-room:${roomId}`;
// Room channels follow the chat permissions; account and session channels stay for the connection's lifetime.
export const isRoomChannel = (channel: string) => channel.startsWith('chat-room:');
export const accountChannel = (accountId: string) => `account:${accountId}`;
export const sessionChannel = (tokenHash: Buffer) => `session:${tokenHash.toString('hex')}`;

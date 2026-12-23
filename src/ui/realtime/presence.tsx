'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import { useTexts } from '@/ui/i18n/language-provider';
import { useRealtimeEvent } from './connection';

// Null until the list has arrived.
const Online = createContext<ReadonlySet<string> | null>(null);

// The accounts that are online right now: the list once after connecting, then the batched changes.
export function PresenceProvider({ children }: { children: ReactNode }) {
  const [online, setOnline] = useState<ReadonlySet<string> | null>(null);
  useRealtimeEvent(['presence:list', 'presence:changed'], (payload) => {
    const { online: came, offline: left } = payload as { online?: string[]; offline?: string[] };
    // The list is the whole truth, a change only adds and removes.
    setOnline((before) => {
      const next = new Set(left === undefined && came ? [] : before);
      for (const id of came ?? []) next.add(id);
      for (const id of left ?? []) next.delete(id);
      return next;
    });
  });
  return <Online value={online}>{children}</Online>;
}

const useIsOnline = (accountId: string | number | undefined) => {
  const online = useContext(Online);
  return accountId !== undefined && Boolean(online?.has(String(accountId)));
};

// How many accounts are online, or null before the list has arrived.
export const useOnlineCount = () => useContext(Online)?.size ?? null;

// The green dot on an avatar, named for screen readers; nothing while the account is not online.
export function OnlineDot({ accountId }: { accountId: string | number }) {
  const label = useTexts().account.presence.online;
  if (!useIsOnline(accountId)) return null;
  return <span className="online-dot" role="img" aria-label={label} />;
}

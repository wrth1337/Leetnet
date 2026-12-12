'use client';

// The tabs of one account in this browser tell each other, on request, whether they are visible, what they show
// and when they were used last. A closed tab simply does not answer, so nothing stale is left behind.
import { useCallback, useEffect, useRef } from 'react';
import type { TabState } from '@/domain/notifications';

// How long a tab waits for the others to answer.
const answerTime = 150;

type Message = { ask: string } | { to: string; tab: TabState };

// Returns a function that asks all tabs of the account, this one included.
export function useTabs(accountId: string) {
  const ask = useRef<() => Promise<{ own: TabState; others: TabState[] }>>(null);

  useEffect(() => {
    // Not crypto.randomUUID: Leetnet also runs over plain HTTP, where browsers withhold it.
    const id = Math.random().toString(36).slice(2);
    let activeAt = document.visibilityState === 'visible' ? Date.now() : 0;
    const own = (): TabState =>
      ({ id, visible: document.visibilityState === 'visible', activeAt, path: window.location.pathname });
    const channel = new BroadcastChannel(`leetnet-tabs:${accountId}`);
    const answers = new Set<(tab: TabState) => void>();
    channel.onmessage = ({ data }: MessageEvent<Message>) => {
      if ('ask' in data) channel.postMessage({ to: data.ask, tab: own() } satisfies Message);
      else if (data.to === id) for (const answer of answers) answer(data.tab);
    };
    ask.current = () => new Promise((resolve) => {
      const others = new Map<string, TabState>();
      const answer = (tab: TabState) => others.set(tab.id, tab);
      answers.add(answer);
      channel.postMessage({ ask: id } satisfies Message);
      setTimeout(() => {
        answers.delete(answer);
        resolve({ own: own(), others: [...others.values()] });
      }, answerTime);
    });

    const used = () => {
      if (document.visibilityState === 'visible') activeAt = Date.now();
    };
    const events = ['focus', 'pointerdown', 'keydown', 'visibilitychange'];
    for (const name of events) window.addEventListener(name, used, true);
    return () => {
      for (const name of events) window.removeEventListener(name, used, true);
      ask.current = null;
      channel.close();
    };
  }, [accountId]);

  return useCallback(() => ask.current?.() ?? Promise.resolve(null), []);
}

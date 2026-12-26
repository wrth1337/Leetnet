'use client';

// The cards of all files linked in the shown messages. They are asked for again when files or grants change
// and after a lost connection, so every card follows the reader's current rights.
import { useEffect, useState } from 'react';
import { fileCardsPerRequest, linkedFiles, type FileCard } from '@/domain/file-links';
import { useRealtime, useSpreadRealtimeEvent } from '@/ui/realtime/connection';

// `failed`: the last request did not succeed; cards that are not known yet stay unknown.
export type FileCards = { cards: Readonly<Record<string, FileCard>>; failed: boolean };

async function fetchCards(ids: readonly string[]): Promise<Record<string, FileCard>> {
  const requests = [];
  for (let start = 0; start < ids.length; start += fileCardsPerRequest) {
    const query = new URLSearchParams(ids.slice(start, start + fileCardsPerRequest).map((id) => ['id', id]));
    requests.push(fetch(`/files/cards?${query}`, { cache: 'no-store' }).then(async (response) => {
      if (!response.ok) throw new Error(`File card request failed with ${response.status}.`);
      return (await response.json() as { cards: Record<string, FileCard> }).cards;
    }));
  }
  return Object.assign({}, ...await Promise.all(requests));
}

export function useFileCards(bodies: readonly (string | null)[]): FileCards {
  // Messages are only rendered in the browser, after the history arrived.
  const ids = bodies.flatMap((body) => body ? linkedFiles(body, window.location.host).ids : []);
  const wanted = [...new Set(ids)].sort().join(' ');
  const [state, setState] = useState<FileCards>({ cards: {}, failed: false });
  const [revision, setRevision] = useState(0);
  const reload = () => setRevision((value) => value + 1);
  const { status } = useRealtime();
  useSpreadRealtimeEvent(['files:changed'], reload);
  const [seen, setSeen] = useState(status);
  if (status !== seen) {
    setSeen(status);
    // Events sent while there was no connection are lost.
    if (status === 'connected') reload();
  }

  useEffect(() => {
    if (!wanted) return;
    // A newer request replaces this one, so a late answer cannot undo a newer decision.
    let replaced = false;
    fetchCards(wanted.split(' ')).then(
      (cards) => { if (!replaced) setState({ cards, failed: false }); },
      (error: unknown) => {
        console.error('Could not load file cards:', error);
        if (!replaced) setState((current) => ({ cards: current.cards, failed: true }));
      },
    );
    return () => { replaced = true; };
  }, [wanted, revision]);

  return state;
}

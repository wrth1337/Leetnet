'use client';

import { createContext, useContext, useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'limited' | 'signed-out';

const Realtime = createContext<{ status: ConnectionStatus; socket: Socket | null }>({ status: 'connecting', socket: null });

// The one place that opens and closes the live connection; features subscribe to `socket`.
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [socket, setSocket] = useState<Socket | null>(null);

  useEffect(() => {
    const connection = io({ transports: ['websocket'], autoConnect: false });
    let retry: ReturnType<typeof setTimeout> | undefined;
    // Socket.IO retries lost connections itself, but not one the server turned down or closed.
    const reconnect = (delay = 5_000) => {
      setStatus('disconnected');
      if (connection.active) return;
      clearTimeout(retry);
      retry = setTimeout(() => connection.connect(), delay);
    };
    // All places of this session are taken by other tabs. No timer: only coming back to this tab asks again.
    let limited = false;
    const comeBack = () => {
      if (!limited || document.visibilityState !== 'visible') return;
      limited = false;
      connection.connect();
    };
    window.addEventListener('focus', comeBack);
    document.addEventListener('visibilitychange', comeBack);
    connection.on('connect', () => {
      setSocket(connection);
      setStatus('connected');
    });
    // Only the handshake tells whether the session has ended; then there is nothing left to retry.
    connection.on('connect_error', (error) => {
      if (error.message === 'unauthorized') setStatus('signed-out');
      else if (error.message === 'too-many-connections') {
        limited = true;
        setStatus('limited');
      } else reconnect();
    });
    // The server closes connections of ended sessions: ask again right away.
    connection.on('disconnect', (reason) => reconnect(reason === 'io server disconnect' ? 0 : undefined));
    connection.connect();
    return () => {
      clearTimeout(retry);
      window.removeEventListener('focus', comeBack);
      document.removeEventListener('visibilitychange', comeBack);
      connection.off();
      connection.disconnect();
    };
  }, []);

  return <Realtime value={{ status, socket }}>{children}</Realtime>;
}

export const useRealtime = () => useContext(Realtime);

// Calls `handler` with the event's payload whenever one of the events arrives; subscribing and cleaning up happen here only.
// The socket is handed out once it first connected, so "connect" means it connected again.
export function useRealtimeEvent(events: readonly string[], handler: (payload: unknown) => void) {
  const { socket } = useRealtime();
  const receive = useEffectEvent((payload: unknown) => handler(payload));
  const names = events.join(' ');
  useEffect(() => {
    if (!socket) return;
    const listener = (payload: unknown) => receive(payload);
    const list = names.split(' ');
    for (const name of list) socket.on(name, listener);
    return () => { for (const name of list) socket.off(name, listener); };
  }, [socket, names]);
}

// For signals that reach every open tab at once: `handler` runs after a random delay, so the tabs do not all ask in
// the same moment. Further signals until then are covered by that one run.
export function useSpreadRealtimeEvent(events: readonly string[], handler: () => void, spreadMs = 1_000) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(handler);
  useEffect(() => { latest.current = handler; });
  useRealtimeEvent(events, () => {
    timer.current ??= setTimeout(() => {
      timer.current = undefined;
      latest.current();
    }, Math.random() * spreadMs);
  });
  useEffect(() => () => {
    clearTimeout(timer.current);
    timer.current = undefined;
  }, []);
}

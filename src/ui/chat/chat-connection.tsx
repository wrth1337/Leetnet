'use client';

import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { loginLocation } from '@/domain/return-path';

type ConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'signed-out';

const labels: Record<ConnectionStatus, string> = {
  connecting: 'Verbinde …',
  connected: 'Verbunden',
  disconnected: 'Getrennt – neuer Versuch …',
  'signed-out': 'Abgemeldet – bitte neu anmelden',
};

const ChatConnection = createContext<{ status: ConnectionStatus; socket: Socket | null }>({ status: 'connecting', socket: null });

// The one place that opens and closes the live connection; features subscribe to `socket`.
export function ChatConnectionProvider({ children }: { children: ReactNode }) {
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
    connection.on('connect', () => {
      setSocket(connection);
      setStatus('connected');
    });
    // Only the handshake tells whether the session has ended; then there is nothing left to retry.
    connection.on('connect_error', (error) => {
      if (error.message === 'unauthorized') setStatus('signed-out');
      else reconnect();
    });
    // The server closes connections of ended sessions: ask again right away.
    connection.on('disconnect', (reason) => reconnect(reason === 'io server disconnect' ? 0 : undefined));
    connection.connect();
    return () => {
      clearTimeout(retry);
      connection.off();
      connection.disconnect();
    };
  }, []);

  return <ChatConnection value={{ status, socket }}>{children}</ChatConnection>;
}

export const useChatConnection = () => useContext(ChatConnection);

export function ChatConnectionStatus() {
  const { status } = useChatConnection();
  const pathname = usePathname();
  return (
    <p className="chat-connection" role="status" data-status={status}>
      {labels[status]}
      {status === 'signed-out' && <> · <a href={loginLocation('required', pathname)}>Anmelden</a></>}
    </p>
  );
}

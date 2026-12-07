'use client';

import { usePathname } from 'next/navigation';
import { loginLocation } from '@/domain/return-path';
import { StatusDot, type StatusTone } from '@/ui/components/status-dot';
import { useRealtime, type ConnectionStatus } from '@/ui/realtime/connection';

const labels: Record<ConnectionStatus, string> = {
  connecting: 'Verbinde …',
  connected: 'Verbunden',
  disconnected: 'Getrennt – neuer Versuch …',
  'signed-out': 'Abgemeldet – bitte neu anmelden',
};

const tones: Record<ConnectionStatus, StatusTone> = {
  connecting: 'neutral', connected: 'success', disconnected: 'warning', 'signed-out': 'danger',
};

export function ChatConnectionStatus() {
  const { status } = useRealtime();
  const pathname = usePathname();
  return (
    <p className="chat-connection" role="status" data-status={status}>
      <StatusDot tone={tones[status]}>{labels[status]}</StatusDot>
      {status === 'signed-out' && <> · <a href={loginLocation('required', pathname)}>Anmelden</a></>}
    </p>
  );
}

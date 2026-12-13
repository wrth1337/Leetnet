'use client';

import { usePathname } from 'next/navigation';
import { loginLocation } from '@/domain/return-path';
import { StatusDot, type StatusTone } from '@/ui/components/status-dot';
import { useTexts } from '@/ui/i18n/language-provider';
import { useRealtime, type ConnectionStatus } from '@/ui/realtime/connection';

const tones: Record<ConnectionStatus, StatusTone> = {
  connecting: 'neutral', connected: 'success', disconnected: 'warning', limited: 'warning', 'signed-out': 'danger',
};

export function ChatConnectionStatus() {
  const { status } = useRealtime();
  const texts = useTexts().chat.connection;
  const labels: Record<ConnectionStatus, string> = {
    connecting: texts.connecting, connected: texts.connected, disconnected: texts.disconnected, limited: texts.limited, 'signed-out': texts.signedOut,
  };
  const pathname = usePathname();
  return (
    <p className="chat-connection" role="status" data-status={status}>
      <StatusDot tone={tones[status]}>{labels[status]}</StatusDot>
      {status === 'signed-out' && <> · <a href={loginLocation('required', pathname)}>{texts.signIn}</a></>}
    </p>
  );
}

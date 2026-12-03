import type { ReactNode } from 'react';
import { ErrorIcon, InfoIcon, SuccessIcon } from '@/ui/icons';

const kinds = {
  success: { role: 'status', Icon: SuccessIcon },
  error: { role: 'alert', Icon: ErrorIcon },
  info: { role: 'status', Icon: InfoIcon },
} as const;

export type NoticeKind = keyof typeof kinds;

// The one way to show feedback: saved, failed or a hint. Errors interrupt screen readers, the others do not.
export function Notice({ kind, id, className, children }: {
  kind: NoticeKind;
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  const { role, Icon } = kinds[kind];
  return (
    <p id={id} className={`notice notice-${kind}${className ? ` ${className}` : ''}`} role={role}>
      <Icon />
      <span>{children}</span>
    </p>
  );
}

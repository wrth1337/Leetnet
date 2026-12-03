import Link from 'next/link';
import { BackIcon } from '@/ui/icons';

// Only shown on narrow screens, where the list and the conversation are separate views.
export function ChatBackLink() {
  return (
    <Link className="button icon-button chat-back" href="/chat" aria-label="Zurück">
      <BackIcon />
    </Link>
  );
}

'use client';

// Toasts and the sound for what arrives while the app is open. Only the front toast is operable and runs out; the ones behind it wait until they come forward.
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { arrivedEntries, entryKey, mentionTitle, notificationAddress, pageOf, playsSound, resultTitle, showsToast, stackToasts,
  type NotificationEntry, type SeenEntries, invitationTitle,
} from '@/domain/notifications';
import { screenPath } from '@/domain/screen';
import { unreadLabel } from '@/domain/unread';
import { formatExactTime } from '@/domain/time-format';
import { Button, IconButton } from '@/ui/components/button';
import { CloseIcon } from '@/ui/icons';
import { EntryPicture, previewText } from './entry-parts';
import { playArrivalSound, useSoundUnlock } from './sound';
import { useNotifications } from './use-notifications';
import { useTabs } from './use-other-tabs';
import { AppLink } from '@/ui/components/app-link';
import { holdNavigation } from '@/ui/components/leave-guard';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

const shownFor = 6_000;

function NotificationToast({ entry, depth, onHold, onDismiss, onOpen }: {
  entry: NotificationEntry;
  // 0 is the front.
  depth: number;
  onHold: (held: boolean) => void;
  onDismiss: () => void;
  onOpen: () => void;
}) {
  const language = useLanguage();
  const texts = useTexts().notifications;
  const router = useRouter();
  const titleId = useId();
  const toast = useRef<HTMLElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const countdown = useRef<Animation>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const held = hovered || focused;
  const running = depth === 0 && !held;

  // Fades out first; without a transition, as in CS 1.6, it is gone at once.
  const leave = () => {
    const element = toast.current;
    if (!element) return;
    element.dataset.leaving = 'true';
    void Promise.allSettled(element.getAnimations().map((animation) => animation.finished)).then(onDismiss);
  };
  const expire = useRef(leave);
  useEffect(() => { expire.current = leave; });

  // The bar is the clock: when it has run out, the toast goes. Something new in it starts the time anew.
  useEffect(() => {
    const animation = bar.current!.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }],
      { duration: shownFor, fill: 'forwards' });
    animation.pause();
    animation.onfinish = () => expire.current();
    countdown.current = animation;
    return () => animation.cancel();
  }, [entry.createdAt]);
  useEffect(() => {
    if (running) countdown.current?.play();
    else countdown.current?.pause();
  }, [running, entry.createdAt]);

  const reportHold = useRef(onHold);
  useEffect(() => { reportHold.current = onHold; });
  useEffect(() => { reportHold.current(held); }, [held]);

  const time = new Date(entry.createdAt);
  return (
    // A click anywhere opens the target; the keyboard has "Open" for that.
    <article
      ref={toast}
      className="toast notification-toast"
      aria-labelledby={titleId}
      data-depth={depth}
      data-unread
      inert={depth > 0}
      onClick={(event) => {
        if ((event.target as Element).closest('a, button')) return;
        onOpen();
        const open = () => router.push(notificationAddress(entry));
        if (!holdNavigation(open)) open();
      }}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      <EntryPicture entry={entry} />
      <span className="notification-title" id={titleId}>
        {entry.kind === 'direct' ? (
          <>
            <span className="notification-sender" title={entry.partner.nickname}>{entry.partner.nickname}</span>
            {entry.count > 1 && <span className="notification-count">{texts.newMessages(unreadLabel(entry.count))}</span>}
          </>
        ) : entry.kind === 'invitation' ? invitationTitle(language, entry)
          : entry.kind === 'result' ? resultTitle(language, entry)
          : entry.kind === 'mention' ? mentionTitle(language, entry) : entry.title}
      </span>
      <time className="notification-time" dateTime={entry.createdAt} title={formatExactTime(language, time)}>{texts.toast.now}</time>
      <IconButton variant="ghost" size="sm" label={texts.toast.close} onClick={leave}><CloseIcon /></IconButton>
      <span className="notification-preview">{previewText(language, entry)}</span>
      <span className="notification-toast-actions">
        <AppLink className="button button-primary button-sm" href={notificationAddress(entry)} onClick={onOpen}>{texts.toast.open}</AppLink>
        <Button variant="ghost" size="sm" type="button" onClick={leave}>{texts.toast.later}</Button>
      </span>
      <span ref={bar} className="notification-toast-time" aria-hidden="true" />
    </article>
  );
}

// Lives next to the page content, so toasts stay while navigating.
export function NotificationToasts({ accountId }: { accountId: string }) {
  const { notifications } = useNotifications();
  const askTabs = useTabs(accountId);
  useSoundUnlock();
  const pathname = usePathname();
  // The projector shows only what everyone may see: nothing of this account pops up or sounds there.
  const quiet = pathname === screenPath;
  const seen = useRef<SeenEntries>(null);
  const [keys, setKeys] = useState<string[]>([]);
  const held = useRef<string | null>(null);
  const stack = useRef<HTMLDivElement>(null);
  // Where the focus was before it moved into a toast, and whether it has to move on after one went.
  const cameFrom = useRef<HTMLElement>(null);
  const refocus = useRef(false);

  useEffect(() => {
    if (!notifications) return;
    const result = arrivedEntries(seen.current, notifications);
    seen.current = result.seen;
    if (quiet || result.arrived.length === 0) return;
    void askTabs().then((tabs) => {
      if (!tabs) return;
      // One sound, for the newest of what arrived together.
      const heard = result.arrived.filter((entry) => playsSound(tabs.own, tabs.others, notificationAddress(entry))).at(-1);
      if (heard && notifications.sound) playArrivalSound(heard.kind);
      const arrived = result.arrived.filter((entry) => showsToast(tabs.own, tabs.others, notificationAddress(entry)));
      if (arrived.length === 0) return;
      const stillNew = new Set(notifications.fresh.map(entryKey));
      setKeys((current) => stackToasts(current.filter((key) => stillNew.has(key)), arrived.map(entryKey), held.current));
    });
  }, [notifications, askTabs, quiet]);

  // What has been read meanwhile, or is open now, has no toast any more.
  const entries = keys.flatMap((key) => notifications?.fresh.find((entry) =>
    entryKey(entry) === key && pageOf(notificationAddress(entry)) !== pathname) ?? []);

  useLayoutEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    const next = stack.current?.querySelector<HTMLElement>('[data-depth="0"] a')
      ?? (cameFrom.current?.isConnected ? cameFrom.current : document.getElementById('start'));
    next?.focus();
  }, [keys]);

  function remove(key: string, moveFocus: boolean) {
    if (held.current === key) held.current = null;
    refocus.current = moveFocus && Boolean(stack.current?.contains(document.activeElement));
    setKeys((current) => current.filter((candidate) => candidate !== key));
  }

  if (quiet || entries.length === 0) return null;
  return (
    <div
      ref={stack}
      className="notification-toasts"
      onFocus={(event) => {
        const from = event.relatedTarget as HTMLElement | null;
        if (from && !event.currentTarget.contains(from)) cameFrom.current = from;
      }}
    >
      {entries.map((entry, depth) => {
        const key = entryKey(entry);
        return (
          <NotificationToast
            key={key}
            entry={entry}
            depth={depth}
            onHold={(holds) => {
              if (holds) held.current = key;
              else if (held.current === key) held.current = null;
            }}
            onDismiss={() => remove(key, true)}
            // The opened page reads it, like an entry of the bell.
            onOpen={() => remove(key, false)}
          />
        );
      })}
    </div>
  );
}

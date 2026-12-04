'use client';

// Changing the page without loading it anew skips the browser's "leave page?" question, so a view with unsaved
// input asks itself. Reloading, closing the tab and signing out stay with the view's "beforeunload" listener.
import { useEffect, useEffectEvent } from 'react';

type Ask = (leave: () => void) => void;

let guard: Ask | null = null;

// True when a view holds the navigation back; it calls `leave` once the user agrees.
export function holdNavigation(leave: () => void) {
  guard?.(leave);
  return guard !== null;
}

// The part of the Navigation API used for the browser's back and forward buttons.
type Traversal = Event & { navigationType: string; destination: { key: string } };
type BrowserNavigation = EventTarget & { traverseTo(key: string): unknown };

export function useLeaveGuard(active: boolean, ask: Ask) {
  const askView = useEffectEvent((leave: () => void) => ask(leave));
  useEffect(() => {
    if (!active) return;
    const own: Ask = (leave) => askView(leave);
    guard = own;
    const { navigation } = window as { navigation?: BrowserNavigation };
    let allowed = false;
    const hold = (event: Event) => {
      const { navigationType, destination, cancelable } = event as Traversal;
      if (allowed || navigationType !== 'traverse' || !cancelable) return;
      event.preventDefault();
      own(() => {
        allowed = true;
        navigation?.traverseTo(destination.key);
      });
    };
    navigation?.addEventListener('navigate', hold);
    return () => {
      navigation?.removeEventListener('navigate', hold);
      if (guard === own) guard = null;
    };
  }, [active]);
}

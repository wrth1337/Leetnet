'use client';

// What a browser needs to present on a projector: full screen, a hidden pointer and a screen that stays on.
import { useEffect, useState, useSyncExternalStore } from 'react';

const idleAfter = 3_000;

// True once neither pointer nor keyboard was used for a moment.
export function useIdle() {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let timer = 0;
    const wait = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), idleAfter);
    };
    const wake = () => {
      setIdle(false);
      wait();
    };
    wait();
    const events = ['pointermove', 'pointerdown', 'keydown'] as const;
    for (const event of events) window.addEventListener(event, wake);
    return () => {
      window.clearTimeout(timer);
      for (const event of events) window.removeEventListener(event, wake);
    };
  }, []);
  return idle;
}

// Keeps the screen on where the browser can, which needs HTTPS or localhost. The browser drops the lock when the
// tab is hidden, so it is asked for again when it comes back.
export function useWakeLock() {
  useEffect(() => {
    if (!('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let left = false;
    const request = async () => {
      if (document.visibilityState !== 'visible') return;
      // Refused, for example on low battery: the view works without it.
      const granted = await navigator.wakeLock.request('screen').catch(() => null);
      if (left) return void granted?.release();
      lock = granted;
    };
    void request();
    document.addEventListener('visibilitychange', request);
    return () => {
      left = true;
      document.removeEventListener('visibilitychange', request);
      void lock?.release();
    };
  }, []);
}

const onFullscreenChange = (changed: () => void) => {
  document.addEventListener('fullscreenchange', changed);
  return () => document.removeEventListener('fullscreenchange', changed);
};

export function useFullscreen() {
  const active = useSyncExternalStore(onFullscreenChange, () => document.fullscreenElement !== null, () => false);
  const available = useSyncExternalStore(onFullscreenChange, () => document.fullscreenEnabled, () => false);
  return {
    active,
    available,
    toggle: () => void (active ? document.exitFullscreen() : document.documentElement.requestFullscreen())
      .catch((error: unknown) => console.error('Could not change to or from full screen:', error)),
  };
}

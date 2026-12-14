'use client';

// Touch devices have no hover: holding a message opens its actions, a touch elsewhere closes them again.
import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';

const holdMs = 500;
// Further than this and the finger scrolls instead of holding.
const moveTolerance = 10;

export function useLongPress() {
  const [openId, setOpenId] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const start = useRef({ x: 0, y: 0 });
  const held = useRef(false);

  const cancel = () => clearTimeout(timer.current);
  useEffect(() => cancel, []);

  useEffect(() => {
    if (openId === null) return;
    const outside = (event: Event) => {
      const row = (event.target as Element).closest?.('[data-actions-open]');
      if (!row) setOpenId(null);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpenId(null); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [openId]);

  const handlers = (id: string) => ({
    onPointerDown: (event: PointerEvent) => {
      cancel();
      held.current = false;
      if (event.pointerType === 'mouse') return;
      start.current = { x: event.clientX, y: event.clientY };
      timer.current = setTimeout(() => { held.current = true; setOpenId(id); }, holdMs);
    },
    onPointerMove: (event: PointerEvent) => {
      if (Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) > moveTolerance) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    // Android opens its own menu on a long press.
    onContextMenu: (event: MouseEvent) => { if (held.current) event.preventDefault(); },
    // Lifting the finger must not follow a link under it.
    onClickCapture: (event: MouseEvent) => {
      if (!held.current) return;
      held.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  });

  return { openId, close: () => setOpenId(null), handlers };
}

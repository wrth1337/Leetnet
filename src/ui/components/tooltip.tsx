'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

type Placement = { left: number; top: number; below: boolean };

const halfWidth = 128; // half of the tooltip's max-width in the skin stylesheet

function placementOf(element: HTMLElement): Placement {
  const rect = element.getBoundingClientRect();
  const center = rect.left + rect.width / 2;
  const below = rect.top < 56;
  return {
    left: Math.min(Math.max(center, halfWidth), Math.max(window.innerWidth - halfWidth, halfWidth)),
    top: below ? rect.bottom : rect.top,
    below,
  };
}

// Shows `label` next to the wrapped control on hover and on keyboard focus.
// The control keeps its own accessible name; the tooltip only repeats it visually.
// It is positioned with `fixed` so scrolling table containers do not clip it.
export function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const visible = placement !== null;

  function show() {
    if (anchor.current) setPlacement(placementOf(anchor.current));
  }

  function hide() {
    setPlacement(null);
  }

  useEffect(() => {
    if (!visible) return;
    // Focusing a control scrolls it into view, so follow the control instead of hiding.
    const follow = () => setPlacement(anchor.current ? placementOf(anchor.current) : null);
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    return () => {
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
    };
  }, [visible]);

  return (
    <span
      ref={anchor}
      className="tooltip-anchor"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !visible) return;
        // A panel behind waits for the next press. A dialog closes at once, as preventing the key would keep it open.
        if (!event.currentTarget.closest('dialog')) event.preventDefault();
        hide();
      }}
    >
      {children}
      {placement && (
        <span role="tooltip" className={placement.below ? 'tooltip tooltip-below' : 'tooltip'} style={{ left: placement.left, top: placement.top }}>
          {label}
        </span>
      )}
    </span>
  );
}

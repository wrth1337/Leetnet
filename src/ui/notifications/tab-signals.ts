'use client';

import { useEffect } from 'react';
import { titleWithCount } from '@/domain/notifications';

// Next.js and React own the title element, so only the text of its node changes.
function writeTitle(count: number) {
  const text = document.querySelector('title')?.firstChild;
  if (!text) return;
  const next = titleWithCount(text.nodeValue ?? '', count);
  if (next !== text.nodeValue) text.nodeValue = next;
}

const iconLinks = () => Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]'));
const iconSize = 64;

// The favicon with a dot in --danger of the current skin at its top right.
async function dottedIcon(source: string): Promise<string | null> {
  const image = new Image(iconSize, iconSize);
  image.src = source;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = iconSize;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.drawImage(image, 0, 0, iconSize, iconSize);
  context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--danger').trim();
  context.beginPath();
  context.arc(iconSize * 0.75, iconSize * 0.25, iconSize * 0.25, 0, 2 * Math.PI);
  context.fill();
  return canvas.toDataURL('image/png');
}

// Shows the number of unread things in the window title, and a dot on the favicon while the bell has something new.
export function useTabSignals(count: number, dot: boolean) {
  useEffect(() => {
    writeTitle(count);
    // Next.js writes the title again after navigating.
    const observer = new MutationObserver(() => writeTitle(count));
    observer.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => {
      observer.disconnect();
      writeTitle(0);
    };
  }, [count]);

  useEffect(() => {
    if (!dot) return;
    let cancelled = false;
    const originals = iconLinks().map((link) => ({ link, href: link.getAttribute('href')!, type: link.getAttribute('type') }));
    if (originals.length === 0) return;
    dottedIcon(originals[0]!.href).then((dotted) => {
      if (cancelled || !dotted) return;
      for (const { link } of originals) {
        link.type = 'image/png';
        link.href = dotted;
      }
    }).catch((error: unknown) => console.error('Could not mark the favicon:', error));
    return () => {
      cancelled = true;
      for (const { link, href, type } of originals) {
        if (type === null) link.removeAttribute('type');
        else link.type = type;
        link.setAttribute('href', href);
      }
    };
  }, [dot]);
}

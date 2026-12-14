'use client';

// The skin on <html data-skin> is what the page shows. Every control that offers it reads it from there,
// so a choice in the user menu also shows in "My account".
import { useSyncExternalStore } from 'react';
import { resolveSkin, type SkinId } from '@/domain/skins';

function subscribe(changed: () => void) {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributeFilter: ['data-skin'] });
  return () => observer.disconnect();
}

const shownSkin = () => resolveSkin(document.documentElement.dataset.skin);

// `rendered` is what the server put on the page.
export function useSkin(rendered: SkinId): SkinId {
  return useSyncExternalStore(subscribe, shownSkin, () => rendered);
}

let saving = false;

// Applies the skin at once and saves it for the account. If that fails, the old skin comes back and the
// reason is returned. undefined: another choice is still being saved, so this one is ignored.
export async function saveSkin(skin: SkinId, texts: { unreachable: string; failed: string }): Promise<string | null | undefined> {
  if (saving) return undefined;
  saving = true;
  const previous = shownSkin();
  document.documentElement.dataset.skin = skin;
  let error: string | null;
  try {
    const body = new FormData();
    body.set('skin', skin);
    const response = await fetch('/account/skin', { method: 'POST', body });
    const data = await response.json() as { skin?: string; error?: string };
    error = response.ok && data.skin ? null : data.error ?? texts.failed;
  } catch {
    error = texts.unreachable;
  }
  if (error !== null) document.documentElement.dataset.skin = previous;
  saving = false;
  return error;
}

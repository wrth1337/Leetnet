'use client';

import { defaultSkin, skins, type SkinId } from '@/domain/skins';
import { useTexts } from '@/ui/i18n/language-provider';
import { saveSkin, useSkin } from '@/ui/skin';
import { MenuChoiceEntry } from './menu-choice';
import { useShowToast } from './toast';

const skinOptions = skins.map(({ id, label }) => ({ value: id, label }));

// "Skin: MMO" in the user menu; the list opens below it.
export function SkinMenuEntry({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const texts = useTexts().account.appearance;
  const unreachable = useTexts().common.unreachable;
  const showToast = useShowToast();
  const skin = useSkin(defaultSkin);

  async function choose(next: SkinId) {
    if (next === skin) return;
    const error = await saveSkin(next, { unreachable, failed: texts.skinFailed });
    if (error) showToast('error', error);
  }

  return (
    <MenuChoiceEntry label={texts.skinCurrent(skins.find((entry) => entry.id === skin)!.label)} open={open} onToggle={onToggle}
      groupLabel={texts.skin} options={skinOptions} value={skin} onChoose={(next) => void choose(next)} />
  );
}

'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { features, partsLostBy, type FeatureKey } from '@/domain/features';
import { Button } from '@/ui/components/button';
import { Dialog } from '@/ui/components/dialog';
import { Actions, useAction } from '@/ui/components/dialog-action';
import { Notice } from '@/ui/components/notice';
import { postForm } from '@/ui/components/post-form';
import { Switch } from '@/ui/components/switch';
import { useTexts } from '@/ui/i18n/language-provider';
import { AnnouncementsIcon, ChatIcon, FilesIcon, PagesIcon, ParticipantsIcon, ScheduleIcon, ScreenIcon, TrophyIcon } from '@/ui/icons';

const icons: Record<FeatureKey, typeof ChatIcon> = {
  chat: ChatIcon,
  files: FilesIcon,
  announcements: AnnouncementsIcon,
  schedule: ScheduleIcon,
  tournaments: TrophyIcon,
  pages: PagesIcon,
  presence: ParticipantsIcon,
  mentions: ChatIcon,
  reactions: ChatIcon,
  polls: AnnouncementsIcon,
  screen: ScreenIcon,
};

const address = '/admin/api/features';

function switchForm(feature: FeatureKey, enabled: boolean) {
  const form = new FormData();
  form.set('feature', feature);
  form.set('enabled', enabled ? 'on' : 'off');
  return form;
}

// Switching on takes effect at once; switching off asks first, because it takes something away from everyone.
export function FeatureSettings({ enabledKeys }: { enabledKeys: FeatureKey[] }) {
  const texts = useTexts().features;
  const router = useRouter();
  const [loaded, setLoaded] = useState(enabledKeys);
  const [enabled, setEnabled] = useState<ReadonlySet<FeatureKey>>(() => new Set(enabledKeys));
  const [confirming, setConfirming] = useState<FeatureKey | null>(null);
  const [saving, setSaving] = useState<FeatureKey | null>(null);
  const [error, setError] = useState<{ feature: FeatureKey; message: string } | null>(null);
  // The page was loaded again, for example because another admin switched something.
  if (loaded !== enabledKeys) {
    setLoaded(enabledKeys);
    setEnabled(new Set(enabledKeys));
  }

  function show(feature: FeatureKey, on: boolean) {
    setEnabled((current) => {
      const next = new Set(current);
      if (on) next.add(feature);
      else next.delete(feature);
      return next;
    });
  }

  async function switchOn(feature: FeatureKey) {
    if (saving) return;
    setSaving(feature);
    setError(null);
    show(feature, true);
    const { ok, data } = await postForm(address, switchForm(feature, true));
    setSaving(null);
    if (!ok) {
      show(feature, false);
      setError({ feature, message: data.error ?? texts.switchFailed });
    }
    router.refresh();
  }

  const asked = features.find(({ key }) => key === confirming)?.key;
  const nameOf = (key: FeatureKey) => texts.items[key].name;

  return (
    <>
      <section className="admin-section admin-form" id="feature-settings" aria-labelledby="feature-settings-title">
        <h2 id="feature-settings-title">{texts.heading}</h2>
        <p className="admin-hint">{texts.hint}</p>
        <ul className="feature-list">
          {features.map(({ key }) => {
            const Icon = icons[key];
            const { name, description } = texts.items[key];
            return (
              <li key={key} className="feature-row">
                <Icon />
                <div className="setting-text">
                  <span className="setting-label" aria-hidden="true">{name}</span>
                  <p id={`feature-${key}-description`} className="setting-description">{description}</p>
                </div>
                <Switch label={name} hideLabel describedBy={`feature-${key}-description`} checked={enabled.has(key)}
                  onChange={(next) => {
                    if (next) void switchOn(key);
                    else if (!saving) {
                      setError(null);
                      setConfirming(key);
                    }
                  }} />
                {error?.feature === key && <Notice kind="error">{error.message}</Notice>}
              </li>
            );
          })}
        </ul>
      </section>
      {/* Outside the section, whose heading styles would otherwise reach into the dialog. */}
      <Dialog open={asked !== undefined} title={asked ? texts.switchOffTitle(nameOf(asked)) : ''} size="sm" onClose={() => setConfirming(null)}>
        {asked && (
          <SwitchOffBody feature={asked} name={nameOf(asked)} lost={partsLostBy(asked, enabled).map((part) => texts.parts[part.key])}
            onClose={() => setConfirming(null)}
            onSwitchedOff={() => {
              show(asked, false);
              setConfirming(null);
              router.refresh();
            }}
            reload={() => router.refresh()} />
        )}
      </Dialog>
    </>
  );
}

function SwitchOffBody({ feature, name, lost, onClose, onSwitchedOff, reload }: {
  feature: FeatureKey;
  name: string;
  lost: string[];
  onClose: () => void;
  onSwitchedOff: () => void;
  reload: () => void;
}) {
  const texts = useTexts();
  const { state, run } = useAction<unknown>(address, onSwitchedOff, { reload });
  const busy = state.kind === 'saving' || state.kind === 'done';
  return (
    <>
      <p>{texts.features.switchOffBody(name)}</p>
      {lost.length > 0 && (
        <>
          <p>{texts.features.alsoDisappear}</p>
          <ul>{lost.map((part) => <li key={part}>{part}</li>)}</ul>
        </>
      )}
      {feature === 'files' && <p>{texts.features.filesWarning}</p>}
      {state.kind === 'error' && <Notice kind="error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={busy} onClick={onClose}>{texts.common.cancel}</Button>
        <Button variant="primary" type="button" disabled={busy} onClick={() => void run(switchForm(feature, false))}>{texts.features.switchOff}</Button>
      </Actions>
    </>
  );
}

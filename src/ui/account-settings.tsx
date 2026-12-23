'use client';

import { useRef, useState, type FormEvent } from 'react';
import { languages, type Language } from '@/domain/i18n/languages';
import { languageNames } from '@/domain/i18n/texts';
import { skins, type SkinId } from '@/domain/skins';
import { maximumNicknameLength, minimumPasswordLength, maximumPasswordLength } from '@/domain/credentials';
import { maximumSeatLength } from '@/domain/seat';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { FormField } from '@/ui/components/form';
import { Notice } from '@/ui/components/notice';
import { Select } from '@/ui/components/select';
import { Switch } from '@/ui/components/switch';
import { useLanguage, useStoredLanguage, useTexts } from '@/ui/i18n/language-provider';
import { switchLanguage, useAfterLanguageSwitch } from '@/ui/i18n/switch-language';
import { VolumeIcon } from '@/ui/icons';
import { previewSound } from '@/ui/notifications/sound';
import { saveSkin, useSkin } from '@/ui/skin';

type Message = { kind: 'ok' | 'error'; text: string };

async function post(url: string, body: FormData, unreachable: string): Promise<{ ok: boolean; data: { error?: string; nickname?: string; seat?: string | null; sound?: boolean; show?: boolean } }> {
  try {
    const response = await fetch(url, { method: 'POST', body });
    return { ok: response.ok, data: await response.json() };
  } catch {
    return { ok: false, data: { error: unreachable } };
  }
}

// Feedback sits inside the card it belongs to.
function MessageLine({ message }: { message: Message | null }) {
  return message && <Notice kind={message.kind === 'error' ? 'error' : 'success'} className="card-message">{message.text}</Notice>;
}

export function ProfileCard({ nickname, nicknameLocked, seat }: { nickname: string; nicknameLocked: boolean; seat: string | null }) {
  const texts = useTexts().account;
  const unreachable = useTexts().common.unreachable;
  const [current, setCurrent] = useState(nickname);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const { ok, data } = await post('/account/nickname', new FormData(event.currentTarget), unreachable);
    setBusy(false);
    if (ok && data.nickname) {
      setCurrent(data.nickname);
      setMessage({ kind: 'ok', text: texts.profile.nicknameSaved(data.nickname) });
    } else {
      setMessage({ kind: 'error', text: data.error ?? texts.profile.nicknameFailed });
    }
  }

  return (
    <Card titleId="profile-title" title={texts.profile.title}>
      {nicknameLocked ? (
        <FormField id="new-nickname" name="nickname" label={texts.profile.nickname} type="text" value={nickname} disabled
          help={texts.profile.nicknameLocked} />
      ) : (
        <form onSubmit={save}>
          <FormField id="new-nickname" name="nickname" label={texts.profile.nickname} type="text" key={current}
            defaultValue={current} maxLength={maximumNicknameLength} autoComplete="username" required />
          <Button type="submit" variant="primary" disabled={busy}>{texts.profile.saveNickname}</Button>
          <MessageLine message={message} />
        </form>
      )}
      <SeatForm seat={seat} />
    </Card>
  );
}

// A form of its own: it also works for the account whose nickname is fixed.
function SeatForm({ seat }: { seat: string | null }) {
  const texts = useTexts().account;
  const unreachable = useTexts().common.unreachable;
  const [current, setCurrent] = useState(seat ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const { ok, data } = await post('/account/seat', new FormData(event.currentTarget), unreachable);
    setBusy(false);
    if (ok && data.seat !== undefined) {
      setCurrent(data.seat ?? '');
      setMessage({ kind: 'ok', text: data.seat === null ? texts.profile.seatRemoved : texts.profile.seatSaved(data.seat) });
    } else {
      setMessage({ kind: 'error', text: data.error ?? texts.profile.seatFailed });
    }
  }

  return (
    <form onSubmit={save} className="card-next-form">
      <FormField id="seat" name="seat" label={texts.profile.seat} type="text" key={current} defaultValue={current}
        maxLength={maximumSeatLength} autoComplete="off" help={texts.profile.seatHelp} />
      <Button type="submit" variant="primary" disabled={busy}>{texts.profile.saveSeat}</Button>
      <MessageLine message={message} />
    </form>
  );
}

// Saved at once; the page then loads again in the new language.
function LanguageChoice() {
  const language = useLanguage();
  const stored = useStoredLanguage();
  const texts = useTexts().language;
  const [chosen, setChosen] = useState<Language>(language);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const field = useRef<HTMLDivElement>(null);

  useAfterLanguageSwitch('account', () => {
    field.current?.querySelector<HTMLButtonElement>('button')?.focus();
    setMessage({ kind: 'ok', text: texts.saved });
  });

  async function choose(next: Language) {
    // The preselected option may only follow the browser; choosing it still has to save it.
    if (busy || next === stored) return;
    setChosen(next);
    setBusy(true);
    setMessage(null);
    const error = await switchLanguage(next, 'account', texts.unreachable);
    if (error === null) return;
    setBusy(false);
    setChosen(language);
    setMessage({ kind: 'error', text: error });
  }

  return (
    <div ref={field} className="language-setting">
      <Select id="language" label={texts.label} options={languageOptions} value={chosen} reportUnchanged
        onChange={(next) => void choose(next as Language)} />
      <MessageLine message={message} />
    </div>
  );
}

const languageOptions = languages.map((value) => ({ value, label: languageNames[value] }));

export function AppearanceCard({ skin }: { skin: SkinId }) {
  const texts = useTexts().account;
  const unreachable = useTexts().common.unreachable;
  const chosen = useSkin(skin);
  const [message, setMessage] = useState<Message | null>(null);

  async function choose(next: SkinId) {
    setMessage(null);
    const error = await saveSkin(next, { unreachable, failed: texts.appearance.skinFailed });
    if (error === undefined) return;
    setMessage(error === null ? { kind: 'ok', text: texts.appearance.skinSaved } : { kind: 'error', text: error });
  }

  return (
    <Card titleId="appearance-title" title={texts.appearance.title}>
      <LanguageChoice />
      <fieldset className="skin-options">
        <legend>{texts.appearance.skin}</legend>
        {skins.map((entry) => (
          <label key={entry.id} className="skin-option">
            <span className="skin-preview" data-skin={entry.id} aria-hidden="true">
              <span className="skin-preview-header"><span className="skin-preview-dot" /></span>
              <span className="skin-preview-panel">
                {/* eslint-disable-next-line leetnet/no-untranslated-text -- Sample letters of the skin's type, not language. */}
                <span className="skin-preview-title">Aa</span>
                <span className="skin-preview-button" />
              </span>
            </span>
            <span className="skin-option-label">
              <input type="radio" name="skin" value={entry.id} checked={chosen === entry.id}
                onChange={() => void choose(entry.id)} />
              {' '}{entry.label}
            </span>
          </label>
        ))}
      </fieldset>
      <MessageLine message={message} />
    </Card>
  );
}

export function NotificationCard({ sound }: { sound: boolean }) {
  const texts = useTexts().account.notifications;
  const unreachable = useTexts().common.unreachable;
  const [enabled, setEnabled] = useState(sound);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  // Saved at once; a failure puts the switch back.
  async function toggle(next: boolean) {
    if (busy) return;
    setEnabled(next);
    setBusy(true);
    setMessage(null);
    const body = new FormData();
    body.set('sound', next ? 'on' : 'off');
    const { ok, data } = await post('/account/sound', body, unreachable);
    setBusy(false);
    if (ok && data.sound === next) {
      setMessage({ kind: 'ok', text: next ? texts.soundOn : texts.soundOff });
    } else {
      setEnabled(!next);
      setMessage({ kind: 'error', text: data.error ?? texts.soundFailed });
    }
  }

  async function listen() {
    setMessage(null);
    if (!await previewSound()) setMessage({ kind: 'error', text: texts.cannotPlay });
  }

  return (
    <Card titleId="notifications-title" title={texts.title}>
      <div className="setting-row">
        <div className="setting-text">
          <span className="setting-label" aria-hidden="true">{texts.sound}</span>
          <p id="sound-description" className="setting-description">{texts.soundDescription}</p>
        </div>
        <div className="setting-controls">
          <Button type="button" size="sm" onClick={() => void listen()}><VolumeIcon />{texts.listen}</Button>
          <Switch label={texts.sound} hideLabel describedBy="sound-description" checked={enabled} onChange={(next) => void toggle(next)} />
        </div>
      </div>
      <MessageLine message={message} />
    </Card>
  );
}

export function OnlineStatusCard({ show }: { show: boolean }) {
  const texts = useTexts().account.presence;
  const unreachable = useTexts().common.unreachable;
  const [enabled, setEnabled] = useState(show);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  // Saved at once; a failure puts the switch back.
  async function toggle(next: boolean) {
    if (busy) return;
    setEnabled(next);
    setBusy(true);
    setMessage(null);
    const body = new FormData();
    body.set('status', next ? 'on' : 'off');
    const { ok, data } = await post('/account/online-status', body, unreachable);
    setBusy(false);
    if (ok && data.show === next) {
      setMessage({ kind: 'ok', text: next ? texts.shown : texts.hidden });
    } else {
      setEnabled(!next);
      setMessage({ kind: 'error', text: data.error ?? texts.statusFailedRetry });
    }
  }

  return (
    <Card titleId="online-status-title" title={texts.title}>
      <div className="setting-row">
        <div className="setting-text">
          <span className="setting-label" aria-hidden="true">{texts.show}</span>
          <p id="online-status-description" className="setting-description">{texts.showDescription}</p>
        </div>
        <div className="setting-controls">
          <Switch label={texts.show} hideLabel describedBy="online-status-description" checked={enabled} onChange={(next) => void toggle(next)} />
        </div>
      </div>
      <MessageLine message={message} />
    </Card>
  );
}

export function SecurityCard() {
  const texts = useTexts().account;
  const unreachable = useTexts().common.unreachable;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setMessage(null);
    const { ok, data } = await post('/account/password', new FormData(form), unreachable);
    setBusy(false);
    if (ok) {
      form.reset();
      setMessage({ kind: 'ok', text: texts.security.changed });
    } else {
      setMessage({ kind: 'error', text: data.error ?? texts.security.failed });
    }
  }

  return (
    <Card titleId="security-title" title={texts.security.title}>
      <form onSubmit={save}>
        <FormField id="current-password" name="currentPassword" label={texts.security.currentPassword} type="password"
          autoComplete="current-password" required />
        <FormField id="new-password" name="newPassword" label={texts.security.newPassword} type="password"
          minLength={minimumPasswordLength} maxLength={maximumPasswordLength} autoComplete="new-password" required />
        <Button type="submit" variant="primary" disabled={busy}>{texts.security.change}</Button>
        <MessageLine message={message} />
      </form>
    </Card>
  );
}

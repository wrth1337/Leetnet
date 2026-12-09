'use client';

import { useState, type FormEvent } from 'react';
import { skins, type SkinId } from '@/domain/skins';
import { maximumNicknameLength, minimumPasswordLength, maximumPasswordLength } from '@/domain/credentials';
import { maximumSeatLength } from '@/domain/seat';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { FormField } from '@/ui/components/form';
import { Notice } from '@/ui/components/notice';
import { Switch } from '@/ui/components/switch';
import { VolumeIcon } from '@/ui/icons';
import { previewSound } from '@/ui/notifications/sound';

type Message = { kind: 'ok' | 'error'; text: string };

async function post(url: string, body: FormData): Promise<{ ok: boolean; data: { error?: string; nickname?: string; seat?: string | null; skin?: string; sound?: boolean } }> {
  try {
    const response = await fetch(url, { method: 'POST', body });
    return { ok: response.ok, data: await response.json() };
  } catch {
    return { ok: false, data: { error: 'Der Server ist nicht erreichbar. Versuche es erneut.' } };
  }
}

// Feedback sits inside the card it belongs to.
function MessageLine({ message }: { message: Message | null }) {
  return message && <Notice kind={message.kind === 'error' ? 'error' : 'success'} className="card-message">{message.text}</Notice>;
}

export function ProfileCard({ nickname, nicknameLocked, seat }: { nickname: string; nicknameLocked: boolean; seat: string | null }) {
  const [current, setCurrent] = useState(nickname);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const { ok, data } = await post('/account/nickname', new FormData(event.currentTarget));
    setBusy(false);
    if (ok && data.nickname) {
      setCurrent(data.nickname);
      setMessage({ kind: 'ok', text: `Dein Nickname ist jetzt ${data.nickname}. Er gilt ab der nächsten Anmeldung.` });
    } else {
      setMessage({ kind: 'error', text: data.error ?? 'Der Nickname konnte nicht gespeichert werden.' });
    }
  }

  return (
    <Card titleId="profile-title" title="Profil">
      {nicknameLocked ? (
        <FormField id="new-nickname" name="nickname" label="Nickname" type="text" value={nickname} disabled
          help="Der Nickname des eingebauten Admin-Kontos ist fest und kann nicht geändert werden." />
      ) : (
        <form onSubmit={save}>
          <FormField id="new-nickname" name="nickname" label="Nickname" type="text" key={current}
            defaultValue={current} maxLength={maximumNicknameLength} autoComplete="username" required />
          <Button type="submit" variant="primary" disabled={busy}>Nickname speichern</Button>
          <MessageLine message={message} />
        </form>
      )}
      <SeatForm seat={seat} />
    </Card>
  );
}

// A form of its own: it also works for the account whose nickname is fixed.
function SeatForm({ seat }: { seat: string | null }) {
  const [current, setCurrent] = useState(seat ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const { ok, data } = await post('/account/seat', new FormData(event.currentTarget));
    setBusy(false);
    if (ok && data.seat !== undefined) {
      setCurrent(data.seat ?? '');
      setMessage({ kind: 'ok', text: data.seat === null ? 'Dein Platz wurde entfernt.' : `Dein Platz ist jetzt ${data.seat}.` });
    } else {
      setMessage({ kind: 'error', text: data.error ?? 'Der Platz konnte nicht gespeichert werden.' });
    }
  }

  return (
    <form onSubmit={save} className="card-next-form">
      <FormField id="seat" name="seat" label="Platz (optional)" type="text" key={current} defaultValue={current}
        maxLength={maximumSeatLength} autoComplete="off" help="Wo du sitzt, etwa „B12“. Die anderen sehen ihn." />
      <Button type="submit" variant="primary" disabled={busy}>Platz speichern</Button>
      <MessageLine message={message} />
    </form>
  );
}

export function AppearanceCard({ skin }: { skin: SkinId }) {
  const [saved, setSaved] = useState<SkinId>(skin);
  const [chosen, setChosen] = useState<SkinId>(skin);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  // Choosing a skin applies it at once and saves it for the account; a failure restores the old one.
  async function choose(next: SkinId) {
    if (busy) return;
    setChosen(next);
    setBusy(true);
    setMessage(null);
    document.documentElement.dataset.skin = next;
    const body = new FormData();
    body.set('skin', next);
    const { ok, data } = await post('/account/skin', body);
    setBusy(false);
    if (ok && data.skin) {
      setSaved(next);
      setMessage({ kind: 'ok', text: 'Dein Skin wurde gespeichert und gilt auf allen Geräten.' });
    } else {
      setChosen(saved);
      document.documentElement.dataset.skin = saved;
      setMessage({ kind: 'error', text: data.error ?? 'Der Skin konnte nicht gespeichert werden.' });
    }
  }

  return (
    <Card titleId="appearance-title" title="Darstellung">
      <fieldset className="skin-options">
        <legend>Skin</legend>
        {skins.map((entry) => (
          <label key={entry.id} className="skin-option">
            <span className="skin-preview" data-skin={entry.id} aria-hidden="true">
              <span className="skin-preview-header"><span className="skin-preview-dot" /></span>
              <span className="skin-preview-panel">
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
    const { ok, data } = await post('/account/sound', body);
    setBusy(false);
    if (ok && data.sound === next) {
      setMessage({ kind: 'ok', text: `Der Ton ist ${next ? 'ein' : 'aus'}geschaltet. Das gilt auf allen Geräten.` });
    } else {
      setEnabled(!next);
      setMessage({ kind: 'error', text: data.error ?? 'Die Ton-Einstellung konnte nicht gespeichert werden.' });
    }
  }

  async function listen() {
    setMessage(null);
    if (!await previewSound()) setMessage({ kind: 'error', text: 'Dein Browser kann den Ton nicht abspielen.' });
  }

  return (
    <Card titleId="notifications-title" title="Benachrichtigungen">
      <div className="setting-row">
        <div className="setting-text">
          <span className="setting-label" aria-hidden="true">Ton</span>
          <p id="sound-description" className="setting-description">Kurzer Ton bei neuen Direktnachrichten und Ankündigungen.</p>
        </div>
        <div className="setting-controls">
          <Button type="button" size="sm" onClick={() => void listen()}><VolumeIcon />Ton anhören</Button>
          <Switch label="Ton" hideLabel describedBy="sound-description" checked={enabled} onChange={(next) => void toggle(next)} />
        </div>
      </div>
      <MessageLine message={message} />
    </Card>
  );
}

export function SecurityCard() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setMessage(null);
    const { ok, data } = await post('/account/password', new FormData(form));
    setBusy(false);
    if (ok) {
      form.reset();
      setMessage({ kind: 'ok', text: 'Dein Passwort wurde geändert. Andere Sitzungen wurden beendet.' });
    } else {
      setMessage({ kind: 'error', text: data.error ?? 'Das Passwort konnte nicht gespeichert werden.' });
    }
  }

  return (
    <Card titleId="security-title" title="Sicherheit">
      <form onSubmit={save}>
        <FormField id="current-password" name="currentPassword" label="Aktuelles Passwort" type="password"
          autoComplete="current-password" required />
        <FormField id="new-password" name="newPassword" label="Neues Passwort" type="password"
          minLength={minimumPasswordLength} maxLength={maximumPasswordLength} autoComplete="new-password" required />
        <Button type="submit" variant="primary" disabled={busy}>Passwort ändern</Button>
        <MessageLine message={message} />
      </form>
    </Card>
  );
}

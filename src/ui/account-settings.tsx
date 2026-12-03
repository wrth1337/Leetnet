'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { skins, type SkinId } from '@/domain/skins';
import { maximumNicknameLength, minimumPasswordLength, maximumPasswordLength } from '@/domain/credentials';
import { Button, FormField } from '@/ui/components/form';
import { Notice } from '@/ui/components/notice';

type Message = { kind: 'ok' | 'error'; text: string };

async function post(url: string, body: FormData): Promise<{ ok: boolean; data: { error?: string; nickname?: string; skin?: string } }> {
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

export function AccountCard({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="panel account-card" aria-labelledby={`${id}-title`}>
      <div className="panel-heading">
        <h2 id={`${id}-title`}>{title}</h2>
      </div>
      <div className="panel-content">{children}</div>
    </section>
  );
}

export function ProfileCard({ nickname, nicknameLocked }: { nickname: string; nicknameLocked: boolean }) {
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
    <AccountCard id="profile" title="Profil">
      {nicknameLocked ? (
        <div>
          <FormField id="new-nickname" name="nickname" label="Nickname" type="text" value={nickname}
            readOnly aria-describedby="nickname-locked" />
          <p id="nickname-locked" className="card-hint">Der Nickname des eingebauten Admin-Kontos ist fest und kann nicht geändert werden.</p>
        </div>
      ) : (
        <form onSubmit={save}>
          <FormField id="new-nickname" name="nickname" label="Nickname" type="text" key={current}
            defaultValue={current} maxLength={maximumNicknameLength} autoComplete="username" required />
          <Button type="submit" disabled={busy}>Nickname speichern</Button>
          <MessageLine message={message} />
        </form>
      )}
    </AccountCard>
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
    <AccountCard id="appearance" title="Darstellung">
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
    </AccountCard>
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
    <AccountCard id="security" title="Sicherheit">
      <form onSubmit={save}>
        <FormField id="current-password" name="currentPassword" label="Aktuelles Passwort" type="password"
          autoComplete="current-password" required />
        <FormField id="new-password" name="newPassword" label="Neues Passwort" type="password"
          minLength={minimumPasswordLength} maxLength={maximumPasswordLength} autoComplete="new-password" required />
        <Button type="submit" disabled={busy}>Passwort ändern</Button>
        <MessageLine message={message} />
      </form>
    </AccountCard>
  );
}

'use client';

import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { isProtectedParticipant } from '@/domain/participant-protection';
import { filterParticipants, type StatusFilter } from '@/domain/participant-search';
import { DisclosureMenu } from '@/ui/components/disclosure-menu';
import { Button, FormField } from '@/ui/components/form';
import { EditIcon, KeyIcon, LockIcon, TrashIcon, UnlockIcon } from '@/ui/icons';
import {
  CreateParticipantDialog,
  DeleteDialog,
  EditNamesDialog,
  ResetPasswordDialog,
  StatusDialog,
  type DialogParticipant,
  type StatusChange,
} from './participant-dialogs';
import { Notice } from '@/ui/components/notice';

type Participant = DialogParticipant & {
  status: 'active' | 'disabled';
  isAdmin: boolean;
  isBuiltInAdmin: boolean;
  groups: string[];
};

type Open =
  | { kind: 'create' }
  | { kind: 'names'; participant: Participant }
  | { kind: 'password'; participant: Participant }
  | { kind: 'status'; change: StatusChange }
  | { kind: 'delete'; participant: Participant };

export function ParticipantsView({ currentAccountId, participants }: {
  currentAccountId: string;
  participants: readonly Participant[] | null;
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  // The table always derives from the server state; a refresh after each change keeps it current.
  const changed = () => router.refresh();
  const visible = participants === null ? [] : filterParticipants(participants, { query, status });

  return (
    <section className="panel" aria-labelledby="participant-accounts-title">
      <div className="panel-heading">
        <h2 id="participant-accounts-title">Teilnehmerkonten</h2>
      </div>
      <div className="panel-content">
        {participants === null
          ? <Notice kind="error">Die Teilnehmerkonten konnten nicht geladen werden. Lade die Seite erneut.</Notice>
          : (
            <>
              <div className="admin-toolbar">
                <FormField id="participant-search" label="Suche nach Name oder Nickname" type="search"
                  value={query} onChange={(event) => setQuery(event.target.value)} />
                <div className="form-field">
                  <label htmlFor="participant-status">Status</label>
                  <select id="participant-status" className="form-input" value={status}
                    onChange={(event) => setStatus(event.target.value as StatusFilter)}>
                    <option value="all">Alle</option>
                    <option value="active">Aktiv</option>
                    <option value="disabled">Deaktiviert</option>
                  </select>
                </div>
                <span className="admin-toolbar-spacer" />
                <Button type="button" onClick={() => setOpen({ kind: 'create' })}>Teilnehmer anlegen</Button>
              </div>
              {participants.length === 0
                ? <p>Es sind noch keine Teilnehmerkonten vorhanden.</p>
                : visible.length === 0
                  ? <Notice kind="info">Keine Konten gefunden. Passe die Suche oder den Filter an.</Notice>
                  : (
                    <div className="table-scroll">
                      <table className="data-table data-table-cards">
                        <caption className="visually-hidden">Teilnehmerkonten</caption>
                        <thead>
                          <tr><th scope="col">Name</th><th scope="col">Nickname</th><th scope="col">Gruppen</th><th scope="col">Status</th><th scope="col">Aktionen</th></tr>
                        </thead>
                        <tbody>
                          {visible.map((p) => {
                            const protectedAccount = isProtectedParticipant(p, currentAccountId);
                            return (
                              <tr key={p.id}>
                                <th scope="row">{p.firstName} {p.lastName}</th>
                                <td data-label="Nickname"><code>{p.nickname}</code></td>
                                <td data-label="Gruppen">{p.groups.join(', ')}</td>
                                <td data-label="Status">{p.status === 'active' ? 'Aktiv' : 'Deaktiviert'}</td>
                                <td>
                                  <DisclosureMenu floating className="row-menu" buttonClassName="button" label="Aktionen" accessibleName={`Aktionen: ${p.nickname}`}>
                                    <RowAction label="Namen bearbeiten" nickname={p.nickname} icon={<EditIcon />} onClick={() => setOpen({ kind: 'names', participant: p })} />
                                    {p.status === 'active' && p.id !== currentAccountId && (
                                      <RowAction label="Passwort neu setzen" nickname={p.nickname} icon={<KeyIcon />} onClick={() => setOpen({ kind: 'password', participant: p })} />
                                    )}
                                    {/* The server rejects both actions for these accounts as well. */}
                                    {!protectedAccount && (
                                      <>
                                        {p.status === 'active'
                                          ? <RowAction label="Deaktivieren" nickname={p.nickname} icon={<LockIcon />} onClick={() => setOpen({ kind: 'status', change: { participant: p, kind: 'disable' } })} />
                                          : <RowAction label="Reaktivieren" nickname={p.nickname} icon={<UnlockIcon />} onClick={() => setOpen({ kind: 'status', change: { participant: p, kind: 'enable' } })} />}
                                        <RowAction danger label="Löschen" nickname={p.nickname} icon={<TrashIcon />} onClick={() => setOpen({ kind: 'delete', participant: p })} />
                                      </>
                                    )}
                                  </DisclosureMenu>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
            </>
          )}
      </div>
      <CreateParticipantDialog open={open?.kind === 'create'} onClose={close} onChanged={changed} />
      <EditNamesDialog participant={open?.kind === 'names' ? open.participant : null} onClose={close} onChanged={changed} />
      <ResetPasswordDialog participant={open?.kind === 'password' ? open.participant : null} onClose={close} onChanged={changed} />
      <StatusDialog change={open?.kind === 'status' ? open.change : null} onClose={close} onChanged={changed} />
      <DeleteDialog participant={open?.kind === 'delete' ? open.participant : null} onClose={close} onChanged={changed} />
    </section>
  );
}

// One entry of a row's menu; the accessible name also says which account it acts on.
function RowAction({ label, nickname, icon, danger, onClick }: {
  label: string; nickname: string; icon: ReactNode; danger?: boolean; onClick: () => void;
}) {
  return (
    <li>
      <button type="button" className={danger ? 'button-danger' : undefined} aria-label={`${label}: ${nickname}`} onClick={onClick}>
        {icon}
        {label}
      </button>
    </li>
  );
}

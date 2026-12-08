'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { grantableActions } from '@/domain/group-actions';
import { hasSwitchableGrants } from '@/domain/group-protection';
import type { Group, Message } from './group-types';
import { postForm } from '@/ui/components/post-form';
import { GroupTag } from '@/ui/components/group-chip';
import { Notice } from '@/ui/components/notice';

export function PermissionsMatrix({ groups }: { groups: readonly Group[] | null }) {
  if (groups === null) {
    return (
      <section className="admin-section">
        <Notice kind="error">Die Gruppen konnten nicht geladen werden. Lade die Seite erneut.</Notice>
      </section>
    );
  }
  return <MatrixContent groups={groups} />;
}

function MatrixContent({ groups }: { groups: readonly Group[] }) {
  const router = useRouter();
  // The server state is the source of truth; the local copy only shows a change before the refresh arrives.
  // While a save or a refresh is open, the server state may be older than the latest click and has to wait.
  const [source, setSource] = useState(groups);
  const [local, setLocal] = useState(groups);
  const [openSaves, setOpenSaves] = useState(0);
  const [refreshing, startRefresh] = useTransition();
  const queue = useRef(Promise.resolve());
  if (groups !== source && openSaves === 0 && !refreshing) {
    setSource(groups);
    setLocal(groups);
  }
  const [message, setMessage] = useState<Message | null>(null);

  const setGrant = (id: string, key: string, granted: boolean) => setLocal((current) => current.map((group) => group.id !== id ? group : {
    ...group,
    grantedActions: granted
      ? [...group.grantedActions.filter((entry) => entry !== key), key]
      : group.grantedActions.filter((entry) => entry !== key),
  }));

  // The saves run in the order of the clicks.
  function toggleGrant(group: Group, key: string, granted: boolean) {
    setMessage(null);
    setGrant(group.id, key, granted);
    setOpenSaves((count) => count + 1);
    queue.current = queue.current.then(() => saveGrant(group, key, granted));
  }

  async function saveGrant(group: Group, key: string, granted: boolean) {
    const form = new FormData();
    form.set('intent', granted ? 'grant' : 'revoke');
    form.set('action', key);
    const { ok, data } = await postForm(`/admin/api/groups/${group.id}`, form);
    if (ok) {
      setMessage({ kind: 'ok', text: `Die Freigabe für „${group.name}“ wurde gespeichert.` });
      startRefresh(() => router.refresh());
    } else {
      setGrant(group.id, key, !granted);
      setMessage({ kind: 'error', text: data.error ?? 'Die Freigabe konnte nicht gespeichert werden.' });
    }
    setOpenSaves((count) => count - 1);
  }

  return (
    <section className="admin-section" aria-labelledby="permission-matrix-title">
        <h2 id="permission-matrix-title">Globale Rechte</h2>
        <p className="admin-hint">Globale Rechte gelten für die ganze App und werden nur mit diesen Schaltern geändert. Die Rechte aller Gruppen eines Kontos addieren sich.</p>
        <div className="table-scroll">
          <table className="data-table data-table-cards permission-matrix">
            <caption className="visually-hidden">Globale Rechte je Gruppe</caption>
            <thead>
              <tr>
                <th scope="col">Gruppe</th>
                {grantableActions.map((action) => <th scope="col" key={action.key}>{action.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {local.map((group) => (
                <tr key={group.id}>
                  <th scope="row"><GroupTag color={group.color}>{group.name}</GroupTag></th>
                  {hasSwitchableGrants(group.role)
                    ? grantableActions.map((action) => (
                      <td key={action.key} data-label={action.label}>
                        <input type="checkbox" aria-label={`${group.name}: ${action.label}`}
                          aria-describedby={`action-description-${action.key}`}
                          checked={group.grantedActions.includes(action.key)}
                          onChange={(event) => toggleGrant(group, action.key, event.currentTarget.checked)} />
                      </td>
                    ))
                    : <td colSpan={grantableActions.length}>Alle Rechte</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className="action-descriptions">
          {grantableActions.map((action) => (
            <div key={action.key}>
              <dt>{action.label}</dt>
              <dd id={`action-description-${action.key}`}>{action.description}</dd>
            </div>
          ))}
        </dl>
        {message && <Notice kind={message.kind === 'error' ? 'error' : 'success'}>{message.text}</Notice>}
    </section>
  );
}

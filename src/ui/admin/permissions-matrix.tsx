'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { grantableActions } from '@/domain/group-actions';
import { hasSwitchableGrants } from '@/domain/group-protection';
import type { Group, Message } from './group-types';
import { postForm } from '@/ui/components/post-form';
import { GroupTag } from '@/ui/components/group-chip';
import { Notice } from '@/ui/components/notice';
import { useFeatures } from '@/ui/features';
import { useTexts } from '@/ui/i18n/language-provider';

export function PermissionsMatrix({ groups }: { groups: readonly Group[] | null }) {
  const texts = useTexts().admin;
  if (groups === null) {
    return (
      <section className="admin-section">
        <Notice kind="error">{texts.groupsLoadFailed}</Notice>
      </section>
    );
  }
  return <MatrixContent groups={groups} />;
}

function MatrixContent({ groups }: { groups: readonly Group[] }) {
  const texts = useTexts().admin;
  const router = useRouter();
  const enabled = useFeatures();
  // The server state is the source of truth; the local copy only shows a change before the refresh arrives.
  // While a save or a refresh is open, the server state may be older than the latest click and has to wait.
  const [source, setSource] = useState(groups);
  const [local, setLocal] = useState(groups);
  const [openSaves, setOpenSaves] = useState(0);
  const [refreshing, startRefresh] = useTransition();
  const queue = useRef(Promise.resolve());
  // For each checkbox with open saves: how many, and what the server last confirmed.
  const unsettled = useRef(new Map<string, { open: number; confirmed: boolean }>());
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
    const cell = `${group.id}:${key}`;
    // Without an open save the checkbox showed the confirmed state.
    const state = unsettled.current.get(cell) ?? { open: 0, confirmed: !granted };
    state.open++;
    unsettled.current.set(cell, state);
    setGrant(group.id, key, granted);
    setOpenSaves((count) => count + 1);
    queue.current = queue.current.then(() => saveGrant(group, key, granted));
  }

  async function saveGrant(group: Group, key: string, granted: boolean) {
    const form = new FormData();
    form.set('intent', granted ? 'grant' : 'revoke');
    form.set('action', key);
    const { ok, data } = await postForm(`/admin/api/groups/${group.id}`, form);
    const cell = `${group.id}:${key}`;
    const state = unsettled.current.get(cell)!;
    if (ok) {
      state.confirmed = granted;
      setMessage({ kind: 'ok', text: texts.permissions.saved(group.name) });
      startRefresh(() => router.refresh());
    } else {
      setMessage({ kind: 'error', text: data.error ?? texts.permissions.saveFailed });
    }
    // Only the last save of a checkbox sets it, so a later click is not undone meanwhile.
    if (--state.open === 0) {
      unsettled.current.delete(cell);
      setGrant(group.id, key, state.confirmed);
    }
    setOpenSaves((count) => count - 1);
  }

  return (
    <section className="admin-section" aria-labelledby="permission-matrix-title">
        <h2 id="permission-matrix-title">{texts.permissions.globalTitle}</h2>
        <p className="admin-hint">{texts.permissions.globalHint}</p>
        <div className="table-scroll">
          <table className="data-table data-table-cards permission-matrix">
            <caption className="visually-hidden">{texts.permissions.caption}</caption>
            <thead>
              <tr>
                <th scope="col">{texts.permissions.group}</th>
                {grantableActions.map((action) => (
                  <th scope="col" key={action.key}>
                    {texts.permissions.actions[action.key].label}
                    {!enabled.has(action.feature) && <span className="feature-off-note">{texts.permissions.featureOff}</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {local.map((group) => (
                <tr key={group.id}>
                  <th scope="row"><GroupTag color={group.color}>{group.name}</GroupTag></th>
                  {hasSwitchableGrants(group.role)
                    ? grantableActions.map((action) => (
                      <td key={action.key} data-label={enabled.has(action.feature) ? texts.permissions.actions[action.key].label : texts.permissions.withFeatureOff(texts.permissions.actions[action.key].label)}>
                        <label>
                          <input type="checkbox" aria-label={texts.permissions.grantLabel(group.name, texts.permissions.actions[action.key].label)} disabled={!enabled.has(action.feature)}
                            aria-describedby={`action-description-${action.key}`}
                            checked={group.grantedActions.includes(action.key)}
                            onChange={(event) => toggleGrant(group, action.key, event.currentTarget.checked)} />
                        </label>
                      </td>
                    ))
                    : <td colSpan={grantableActions.length}>{texts.permissions.allRights}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className="action-descriptions">
          {grantableActions.map((action) => (
            <div key={action.key}>
              <dt>{texts.permissions.actions[action.key].label}</dt>
              <dd id={`action-description-${action.key}`}>
                {texts.permissions.actions[action.key].description}{!enabled.has(action.feature) && texts.permissions.featureOffSentence}
              </dd>
            </div>
          ))}
        </dl>
        {message && <Notice kind={message.kind === 'error' ? 'error' : 'success'}>{message.text}</Notice>}
    </section>
  );
}

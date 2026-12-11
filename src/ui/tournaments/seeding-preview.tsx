'use client';

import { useState, type ReactNode } from 'react';
import { groupName, groupOfSeed } from '@/domain/tournament-groups';
import type { TournamentDetail } from '@/domain/tournaments';
import { Button, IconButton } from '@/ui/components/button';
import { Notice } from '@/ui/components/notice';
import { postForm } from '@/ui/components/post-form';
import { ChevronDownIcon, ChevronUpIcon } from '@/ui/icons';
import { useTexts } from '@/ui/i18n/language-provider';
import { CompetitorName } from './competitor-name';

// The drawn order with buttons to change it. In a group stage each entry shows the group its seed leads to;
// `children` follows the list, as the tree a knockout draw leads to.
export function SeedingPreview({ tournament, onChanged, children }: {
  tournament: TournamentDetail; onChanged: () => void; children?: ReactNode;
}) {
  const allTexts = useTexts();
  const texts = allTexts.tournamentsBracket.seeding;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Sent along with every change, so one made in between is noticed.
  const order = tournament.seeding!;
  const nameOf = (entryId: string) => tournament.competitors.find((entry) => entry.entryId === entryId)?.name ?? '';

  async function send(intent: 'draw' | 'move-seed', fields: Record<string, string> = {}) {
    setSaving(true);
    setError(null);
    const form = new FormData();
    form.set('intent', intent);
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    const { ok, data } = await postForm(`/tournaments/${tournament.id}/actions`, form);
    setSaving(false);
    if (!ok) setError(data.error ?? allTexts.common.changeFailed);
    onChanged();
  }
  const move = (entryId: string, direction: 'up' | 'down') =>
    void send('move-seed', { entryId, direction, seeding: order.join(',') });

  return (
    <>
      {error && <Notice kind="error">{error}</Notice>}
      <section className="seeding" aria-labelledby="seeding-title">
        <div className="seeding-head">
          <div>
            <h2 id="seeding-title">{texts.title}</h2>
            <p>{texts.hint}</p>
          </div>
          <Button type="button" disabled={saving} onClick={() => void send('draw')}>{texts.redraw}</Button>
        </div>
        <ol className="tournament-list">
          {order.map((entryId, index) => (
            <li className="tournament-row seeding-row" key={entryId}>
              <span className="seeding-seed">{index + 1}.</span>
              <span className="tournament-row-text"><CompetitorName tournament={tournament} entryId={entryId} /></span>
              {tournament.format === 'groups' && (
                <span className="seeding-group">{groupName(groupOfSeed(index + 1, tournament.groupCount!) + 1, allTexts.tournaments)}</span>
              )}
              {/* Not disabled while saving, so the keyboard focus stays on the button. */}
              <IconButton variant="ghost" size="sm" label={texts.up(nameOf(entryId))}
                aria-disabled={index === 0 || saving || undefined}
                onClick={() => { if (index > 0 && !saving) move(entryId, 'up'); }}><ChevronUpIcon /></IconButton>
              <IconButton variant="ghost" size="sm" label={texts.down(nameOf(entryId))}
                aria-disabled={index === order.length - 1 || saving || undefined}
                onClick={() => { if (index < order.length - 1 && !saving) move(entryId, 'down'); }}><ChevronDownIcon /></IconButton>
            </li>
          ))}
        </ol>
      </section>
      {children}
    </>
  );
}

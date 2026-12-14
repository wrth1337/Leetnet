'use client';

import { lazyDialog } from '@/ui/components/lazy-dialog';
import { useState } from 'react';
import { formatScheduleTime, groupScheduleByDay, type Schedule, type ScheduleItem } from '@/domain/schedule';
import { formatServerTime } from '@/domain/time-format';
import { tournamentsOfDay } from '@/domain/tournament-programme';
import { Button } from '@/ui/components/button';
import { EmptyState } from '@/ui/components/empty-state';
import { Notice } from '@/ui/components/notice';
import { RowMenu } from '@/ui/components/row-menu';
import { StatusDot } from '@/ui/components/status-dot';
import { useServerClock } from '@/ui/components/use-server-clock';
import { ViewHeader } from '@/ui/components/view-header';
import { EditIcon, PlusIcon, TrashIcon } from '@/ui/icons';
import { Markdown } from '@/ui/markdown';
import { useRealtimeEvent } from '@/ui/realtime/connection';
import { useLiveData } from '@/ui/realtime/use-live-data';
import { DayTournaments } from './day-tournaments';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

const DeleteScheduleDialog = lazyDialog(() => import('./schedule-dialogs').then((m) => m.DeleteScheduleDialog), (props) => props.item !== null);
const ScheduleItemDialog = lazyDialog(() => import('./schedule-dialogs').then((m) => m.ScheduleItemDialog), (props) => props.open);

type OpenDialog = { kind: 'create' } | { kind: 'edit' | 'delete'; item: ScheduleItem } | null;

// The programme by days, the tournaments of a day in a row of their own. It loads again whenever the server signals a change of
// either and after a lost connection.
export function ScheduleView({ initial }: { initial: Schedule | null }) {
  const language = useLanguage();
  const allTexts = useTexts();
  const texts = allTexts.schedule;
  const { data, failed, reload } = useLiveData<Schedule>('/schedule/list');
  useRealtimeEvent(['schedule:changed', 'tournaments:changed', 'features:changed'], () => void reload());
  const schedule = data ?? initial;
  const now = useServerClock(schedule?.now ?? new Date(0).toISOString());
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const close = () => setDialog(null);
  const changed = () => void reload();
  const canManage = schedule?.canManage ?? false;

  return (
    <>
      <ViewHeader title={texts.title}
        action={canManage && (
          <Button variant="primary" type="button" onClick={() => setDialog({ kind: 'create' })}><PlusIcon />{texts.create}</Button>
        )}>
        {canManage && <p className="content-meta">{texts.serverTime} <time>{formatServerTime(language, new Date(now))}</time></p>}
      </ViewHeader>
      {schedule === null ? (
        <EmptyState kind="error" action={<Button type="button" onClick={changed}>{texts.retry}</Button>}>
          {texts.loadFailed}
        </EmptyState>
      ) : (
        <>
          {failed && <Notice kind="error">{texts.refreshFailed}</Notice>}
          {schedule.items.length === 0 && (
            <EmptyState title={texts.emptyTitle} action={canManage && (
              <Button type="button" onClick={() => setDialog({ kind: 'create' })}><PlusIcon />{texts.create}</Button>
            )}>{texts.empty}</EmptyState>
          )}
          {groupScheduleByDay(language, schedule.items, now).map((day) => {
            const programme = day.items.filter((item) => !item.tournament);
            return (
              <section className="schedule-day" key={day.key} aria-labelledby={`schedule-day-${day.key}`}>
                <h2 id={`schedule-day-${day.key}`}>{day.heading}</h2>
                <DayTournaments dayKey={day.key} tournaments={tournamentsOfDay(day.items, allTexts.tournaments)} />
                {programme.length > 0 && (
                  <ul className="schedule-list">
                    {programme.map(({ state, ...item }) => (
                      <li className="schedule-item" data-state={state} key={item.id}>
                        <p className="schedule-time">
                          {formatScheduleTime(language, new Date(item.startsAt), item.endsAt ? new Date(item.endsAt) : null)}
                        </p>
                        <div className="schedule-body">
                          <h3>{item.title}</h3>
                          {state === 'running' && <StatusDot tone="success">{texts.running}</StatusDot>}
                          {state === 'past' && <span className="visually-hidden">{texts.past}</span>}
                          {item.location && <p className="schedule-location">{item.location}</p>}
                          {item.description && <Markdown source={item.description} />}
                        </div>
                        {canManage && (
                          <RowMenu name={item.title}>
                            <li>
                              <button type="button" onClick={() => setDialog({ kind: 'edit', item })}><EditIcon />{texts.edit}</button>
                            </li>
                            <li>
                              <button type="button" className="menu-danger" onClick={() => setDialog({ kind: 'delete', item })}>
                                <TrashIcon />{texts.delete}
                              </button>
                            </li>
                          </RowMenu>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </>
      )}
      <ScheduleItemDialog open={dialog?.kind === 'create'} onClose={close} onChanged={changed} />
      <ScheduleItemDialog open={dialog?.kind === 'edit'} item={dialog?.kind === 'edit' ? dialog.item : undefined}
        onClose={close} onChanged={changed} />
      <DeleteScheduleDialog item={dialog?.kind === 'delete' ? dialog.item : null} onClose={close} onChanged={changed} />
    </>
  );
}

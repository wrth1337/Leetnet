'use client';

import { useEffect, useRef, useState } from 'react';
import { adminEventKinds } from '@/domain/admin-events';
import { formatLogTime, logPersonValue, type LogEntry } from '@/domain/admin-log';
import { AppLink } from '@/ui/components/app-link';
import { Button } from '@/ui/components/button';
import { EmptyState } from '@/ui/components/empty-state';
import { FilterMenu } from '@/ui/components/filter-menu';
import { FormField } from '@/ui/components/form';
import { LogList } from '@/ui/components/log-list';
import { Notice } from '@/ui/components/notice';
import { SearchField } from '@/ui/components/search-field';
import { Skeleton } from '@/ui/components/skeleton';
import { useTexts } from '@/ui/i18n/language-provider';
import { AdminHeader } from './admin-header';
import { useAdminLog } from './use-admin-log';

const noFilter = { person: 'all', kind: 'all', from: '', to: '', search: '' };

export function LogView() {
  const texts = useTexts().admin.log;
  const [filter, setFilter] = useState(noFilter);
  const change = (part: Partial<typeof noFilter>) => setFilter((current) => ({ ...current, ...part }));
  const query = new URLSearchParams(
    Object.entries(filter).filter(([, value]) => value !== '' && value !== 'all'),
  ).toString();
  const { log, failed, loadingOlder, loadOlder } = useAdminLog(query);

  const personOptions = [
    { value: 'all', label: texts.all },
    ...(log?.persons ?? []).map((person) => ({
      value: logPersonValue(person),
      label: person.kind === 'deleted' ? texts.deletedPerson(person.name) : person.label ?? texts.noPerson,
    })),
  ];
  const kindOptions = [
    { value: 'all', label: texts.all },
    ...adminEventKinds.map((kind) => ({ value: kind, label: texts.kinds[kind] ?? kind })),
  ];

  return (
    <>
      <AdminHeader view="log" />
      <div className="filter-bar log-filters">
        <SearchField id="log-search" label={texts.search} value={filter.search}
          onChange={(event) => change({ search: event.target.value })} />
        <FilterMenu label={texts.person} value={filter.person} options={personOptions} onChange={(person) => change({ person })} />
        <FilterMenu label={texts.kind} value={filter.kind} options={kindOptions} onChange={(kind) => change({ kind })} />
        <FormField id="log-from" label={texts.from} type="datetime-local" value={filter.from}
          onChange={(event) => change({ from: event.target.value })} />
        <FormField id="log-to" label={texts.to} type="datetime-local" value={filter.to}
          onChange={(event) => change({ to: event.target.value })} />
      </div>
      {failed && <Notice kind="error">{texts.loadFailed}</Notice>}
      {log === null ? (
        !failed && <Skeleton label={texts.loading} />
      ) : log.entries.length === 0 ? (
        log.query === '' ? <EmptyState>{texts.empty}</EmptyState> : (
          <EmptyState action={<Button type="button" onClick={() => setFilter(noFilter)}>{texts.reset}</Button>}>
            {texts.noMatch}
          </EmptyState>
        )
      ) : (
        <>
          <LogList label={texts.list} lines={log.entries.map((entry) => ({
            id: entry.id,
            at: entry.at,
            time: formatLogTime(new Date(entry.at)),
            actor: entry.actor ?? <><span aria-hidden="true">–</span><span className="visually-hidden">{texts.noPerson}</span></>,
            action: entry.action,
            text: <Summary entry={entry} />,
          }))} />
          {log.next !== null && <LoadOlder loading={loadingOlder} failed={failed} onLoad={() => void loadOlder()} />}
        </>
      )}
    </>
  );
}

// The part that names a target which still exists is the link to it.
function Summary({ entry: { summary, link } }: { entry: LogEntry }) {
  const at = link ? summary.indexOf(link.label) : -1;
  if (!link || at < 0) return summary;
  return (
    <>
      {summary.slice(0, at)}
      <AppLink href={link.href}>{link.label}</AppLink>
      {summary.slice(at + link.label.length)}
    </>
  );
}

// Loads by itself when the end of the list comes into view; the button is the way with the keyboard and after a failure.
function LoadOlder({ loading, failed, onLoad }: { loading: boolean; failed: boolean; onLoad: () => void }) {
  const texts = useTexts().admin.log;
  const button = useRef<HTMLDivElement>(null);
  const load = useRef(onLoad);
  useEffect(() => { load.current = onLoad; });
  useEffect(() => {
    if (failed || loading || !button.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) load.current();
    });
    observer.observe(button.current);
    return () => observer.disconnect();
  }, [failed, loading]);
  return (
    <div ref={button} className="table-more">
      <Button type="button" aria-disabled={loading || undefined} onClick={onLoad}>
        {loading ? texts.loadingOlder : texts.loadOlder}
      </Button>
    </div>
  );
}

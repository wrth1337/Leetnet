'use client';

import { useState, type ReactNode } from 'react';
import { skins, type SkinId } from '@/domain/skins';
import { Avatar } from '@/ui/components/avatar';
import { Badge } from '@/ui/components/badge';
import { Button, IconButton } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { Chip, Chips } from '@/ui/components/chip';
import { ColorSwatches } from '@/ui/components/color-swatches';
import { GroupChip } from '@/ui/components/group-chip';
import { DetailPanel } from '@/ui/components/detail-panel';
import { Dialog } from '@/ui/components/dialog';
import { DisclosureMenu } from '@/ui/components/disclosure-menu';
import { EmptyState } from '@/ui/components/empty-state';
import { FilterMenu } from '@/ui/components/filter-menu';
import { FormField } from '@/ui/components/form';
import { Notice } from '@/ui/components/notice';
import { RowMenu } from '@/ui/components/row-menu';
import { Segmented } from '@/ui/components/segmented';
import { Select } from '@/ui/components/select';
import { Skeleton } from '@/ui/components/skeleton';
import { StatusDot } from '@/ui/components/status-dot';
import { Switch } from '@/ui/components/switch';
import { TabLinks } from '@/ui/components/tab-links';
import { Tabs } from '@/ui/components/tabs';
import { Toast, useShowToast } from '@/ui/components/toast';
import { ViewHeader } from '@/ui/components/view-header';
import { EditIcon, TrashIcon } from '@/ui/icons';

// Every building block with its variants and states, once per skin. The sample data is fixed, so the
// screenshot comparison (tests/browser/component-gallery.test.ts) sees the same page every time.
export function ComponentGallery() {
  return (
    <div className="gallery">
      {skins.map((skin) => <SkinSection key={skin.id} skin={skin.id} label={skin.label} />)}
    </div>
  );
}

const roles = [
  { value: 'none', label: 'Kein Zugriff' },
  { value: 'read', label: 'Lesen' },
  { value: 'write', label: 'Schreiben' },
] as const;

const people = [
  { id: '1', initials: 'BW', name: 'Benno Winter', meta: 'Admin' },
  { id: '2', initials: 'TT', name: 'Tina Teilnehmer', meta: 'Mitglied' },
  { id: '3', initials: 'PP', name: 'Paul Pixel', meta: 'Gast' },
] as const;

const modes = [{ value: 'write', label: 'Schreiben' }, { value: 'preview', label: 'Vorschau' }] as const;

function SkinSection({ skin, label }: { skin: SkinId; label: string }) {
  const titleId = `gallery-${skin}`;
  const [mode, setMode] = useState<(typeof modes)[number]['value']>('write');
  const [role, setRole] = useState('read');
  const [filter, setFilter] = useState<'all' | 'active'>('all');
  const [on, setOn] = useState(true);
  const [tab, setTab] = useState<'overview' | 'groups'>('overview');
  const [dialog, setDialog] = useState(false);
  const show = useShowToast();

  return (
    <section className="gallery-skin" data-skin={skin} aria-labelledby={titleId}>
      <h2 id={titleId} className="gallery-title">{label}</h2>

      <Block title="Knöpfe">
        <div className="gallery-row">
          <Button variant="primary" type="button">Primär</Button>
          <Button type="button">Sekundär</Button>
          <Button variant="ghost" type="button">Geister</Button>
          <Button variant="danger" type="button">Löschen</Button>
          <Button type="button" disabled>Deaktiviert</Button>
          <Button type="button" aria-pressed>Gedrückt</Button>
          <Button type="button" className="gallery-focus">Mit Fokus</Button>
        </div>
        <div className="gallery-row">
          <Button size="sm" type="button">Klein</Button>
          <Button type="button">Standard</Button>
          <Button size="lg" variant="primary" type="button">Groß</Button>
          <IconButton label="Bearbeiten"><EditIcon /></IconButton>
          <IconButton label="Entfernen" variant="danger"><TrashIcon /></IconButton>
          <IconButton label="Gesperrt" disabled><TrashIcon /></IconButton>
        </div>
      </Block>

      <Block title="Felder und Auswahl">
        <div className="gallery-columns">
          <FormField id={`${skin}-name`} label="Name" defaultValue="Benno" help="So heißt du im Chat." />
          <FormField id={`${skin}-room`} label="Raum (optional)" placeholder="z. B. Turnier" />
          <FormField id={`${skin}-error`} label="Nickname" defaultValue="Admin" error="Dieser Nickname ist vergeben." />
          <FormField id={`${skin}-off`} label="Gesperrt" defaultValue="Nicht änderbar" disabled />
          <Select id={`${skin}-role`} label="Zugriff" options={roles} value={role} onChange={setRole} />
        </div>
        <div className="gallery-row">
          <Switch label="Benachrichtigungen" checked={on} onChange={setOn} />
          <Switch label="Gesperrt" checked={false} onChange={() => undefined} disabled />
          <Segmented label="Ansicht" options={modes} value={mode} onChange={setMode} />
        </div>
        <div className="gallery-row">
          <label><input type="checkbox" defaultChecked /> Angekreuzt</label>
          <label><input type="checkbox" /> Frei</label>
          <label><input type="checkbox" className="gallery-focus" /> Mit Fokus</label>
          <label><input type="checkbox" defaultChecked disabled /> Gesperrt an</label>
          <label><input type="checkbox" disabled /> Gesperrt aus</label>
        </div>
        <div className="gallery-row">
          <label><input type="radio" name={`${skin}-choice`} defaultChecked /> Gewählt</label>
          <label><input type="radio" name={`${skin}-choice`} /> Andere Wahl</label>
          <label><input type="radio" disabled /> Gesperrt</label>
        </div>
      </Block>

      <Block title="Chips, Badges, Status und Avatare">
        <Chips label="Gruppen">
          <Chip>Organisation</Chip>
          <GroupChip color="blue">Turnier</GroupChip>
          <GroupChip color="red">Admins</GroupChip>
          <GroupChip color="green" remove={{ label: 'Aus Küche entfernen', onRemove: () => undefined }}>Küche</GroupChip>
        </Chips>
        <ColorSwatches name={`${skin}-group-color`} defaultValue="neutral" />
        <div className="gallery-row">
          <FilterMenu label="Status" value={filter} onChange={setFilter}
            options={[{ value: 'all', label: 'Alle' }, { value: 'active', label: 'Aktiv' }]} />
        </div>
        <div className="gallery-row">
          <Badge>Neutral</Badge>
          <Badge tone="accent">3</Badge>
          <Badge tone="success">Aktiv</Badge>
          <Badge tone="warning">Zurückgenommen</Badge>
          <Badge tone="danger">Gesperrt</Badge>
          <StatusDot tone="success">Verbunden</StatusDot>
          <StatusDot tone="warning">Unterbrochen</StatusDot>
          <StatusDot tone="danger">Abgemeldet</StatusDot>
          <StatusDot>Unbekannt</StatusDot>
        </div>
        <div className="gallery-row">
          <Avatar id={0} size="sm">BW</Avatar>
          <Avatar id={1}>TT</Avatar>
          <Avatar id={2}>PP</Avatar>
          <Avatar id={3} size="lg">ZZ</Avatar>
          <Avatar>#</Avatar>
        </div>
      </Block>

      <Block title="Tabelle, Liste und Detailpanel">
        <table className="data-table">
          <thead>
            <tr><th scope="col">Raum</th><th scope="col">Mitglieder</th><th scope="col">Aktionen</th></tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Allgemein</th>
              <td>12</td>
              <td>
                <RowMenu name="Allgemein">
                  <li><button type="button">Umbenennen</button></li>
                  <li><button type="button">Löschen</button></li>
                </RowMenu>
              </td>
            </tr>
          </tbody>
        </table>
        <div className="gallery-split">
          <ul className="list-rows" aria-label="Personen">
            {people.map((person, index) => (
              <li key={person.id} className="list-row" aria-current={index === 1 || undefined}>
                <Avatar id={person.id}>{person.initials}</Avatar>
                <span className="list-row-main">
                  <span>{person.name}</span>
                  <span className="list-row-meta">{person.meta}</span>
                </span>
              </li>
            ))}
          </ul>
          <DetailPanel title="Tina Teilnehmer" avatar={<Avatar id={2} size="lg">TT</Avatar>}
            status={<StatusDot tone="success">Aktiv</StatusDot>} onClose={() => undefined}
            properties={[
              { term: 'Nickname', value: 'Tina' },
              { term: 'Gruppen', value: <Chips label="Gruppen von Tina"><Chip>Turnier</Chip></Chips> },
            ]}
            actions={<><Button type="button">Passwort zurücksetzen</Button><Button variant="danger" type="button">Konto löschen</Button></>} />
        </div>
      </Block>

      <Block title="Tabs und Menü">
        <Tabs label="Rechte" value={tab} onChange={setTab} tabs={[
          { value: 'overview', label: 'Übersicht', content: <p>Alle Gruppen und ihre Rechte.</p> },
          { value: 'groups', label: 'Gruppen', content: <p>Mitglieder und Freigaben.</p> },
        ]} />
        <TabLinks label="Ansichten" current="overview" links={[
          { key: 'overview', href: '#', label: 'Übersicht' },
          { key: 'groups', href: '#', label: 'Gruppen' },
        ]} />
        <div className="gallery-row">
          <DisclosureMenu label="Menü" buttonClassName="button">
            <li><a href="#">Mein Konto</a></li>
            <li><button type="button">Abmelden</button></li>
          </DisclosureMenu>
        </div>
      </Block>

      <Block title="Meldungen, Toast und Dialog">
        <Notice kind="success">Gespeichert.</Notice>
        <Notice kind="error">Die Änderung konnte nicht gespeichert werden.</Notice>
        <Notice kind="info">Keine Konten gefunden.</Notice>
        <Toast kind="success" text="Datei hochgeladen." />
        <Toast kind="error" text="Upload fehlgeschlagen." onClose={() => undefined} />
        <div className="dialog dialog-sm">
          <h3 className="dialog-title">Konto „LKoch“ löschen</h3>
          <p>Das Konto wird endgültig entfernt.</p>
          <Notice kind="error">Das Löschen ist fehlgeschlagen.</Notice>
          <div className="dialog-actions">
            <Button variant="ghost" type="button">Abbrechen</Button>
            <Button variant="danger" type="button">Endgültig löschen</Button>
          </div>
        </div>
        <div className="gallery-row">
          <Button type="button" onClick={() => setDialog(true)}>Dialog öffnen</Button>
          <Button type="button" onClick={() => show('success', 'Gespeichert.')}>Toast zeigen</Button>
        </div>
        <Dialog open={dialog} size="sm" title="Wirklich fortfahren?" onClose={() => setDialog(false)}>
          <p>Nichts wird verändert.</p>
          <div className="dialog-actions">
            <Button type="button" onClick={() => setDialog(false)}>Abbrechen</Button>
          </div>
        </Dialog>
      </Block>

      <Block title="Ansichtskopf und Karten">
        <ViewHeader level={2} crumbs={[{ label: 'Verwaltung' }, { label: 'Seiten', href: '#' }, { label: 'Seite bearbeiten' }]}
          title="Seite bearbeiten" badge={<Badge tone="success">Aktiv</Badge>}
          action={<Button type="button" size="sm">Bearbeiten</Button>}>
          <p className="content-meta">Zuletzt geändert am 3. Mai · Autor: BWinter</p>
        </ViewHeader>
        <Card title="Sicherheit" titleId={`${skin}-card`}>
          <FormField id={`${skin}-card-password`} label="Neues Passwort" type="password" />
          <Button type="button" variant="primary">Passwort ändern</Button>
        </Card>
      </Block>

      <Block title="Leere Zustände und Ladeplatzhalter">
        <div className="gallery-columns">
          <EmptyState action={<Button variant="primary" type="button">Hochladen</Button>}>Noch keine Dateien in „Patches“.</EmptyState>
          <EmptyState kind="forbidden">Dafür fehlt dir das Recht.</EmptyState>
          <EmptyState kind="error" role="status" action={<Button type="button">Erneut versuchen</Button>}>Laden fehlgeschlagen.</EmptyState>
          <EmptyState kind="done" title="Alles gelesen">Neue Direktnachrichten und Ankündigungen erscheinen hier.</EmptyState>
        </div>
        <Skeleton rows={3} />
      </Block>
    </section>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="gallery-block">
      <h3>{title}</h3>
      {children}
    </div>
  );
}

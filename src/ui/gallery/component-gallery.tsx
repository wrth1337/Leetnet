'use client';

import { useState, type ReactNode } from 'react';
import { useTexts } from '@/ui/i18n/language-provider';
import { skins, type SkinId } from '@/domain/skins';
import { Avatar } from '@/ui/components/avatar';
import { Badge } from '@/ui/components/badge';
import { Mention } from '@/ui/components/mention';
import { ReactionBar, ReactionChips } from '@/ui/components/reactions';
import { ResultBars } from '@/ui/components/result-bars';
import { ScreenResults, ScreenTables, ScreenTree } from '@/ui/components/screen-board';
import { ScreenBar, ScreenDocument, ScreenEntry, ScreenSlide, ScreenTiles } from '@/ui/components/screen-slide';
import { RepeatableFields } from '@/ui/components/repeatable-fields';
import { SuggestionList } from '@/ui/components/suggestion-list';
import { Button, IconButton } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { Chip, Chips } from '@/ui/components/chip';
import { ColorSwatches } from '@/ui/components/color-swatches';
import { GroupChip } from '@/ui/components/group-chip';
import { DetailPanel } from '@/ui/components/detail-panel';
import { Dialog } from '@/ui/components/dialog';
import { LogList } from '@/ui/components/log-list';
import { DisclosureMenu } from '@/ui/components/disclosure-menu';
import { EmptyState } from '@/ui/components/empty-state';
import { FileTypeTile } from '@/ui/components/file-type-tile';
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
import { KeptInput, VersionComparison, VersionConflictDialog } from '@/ui/components/version-conflict';
import { AnnouncementList } from '@/ui/announcements/announcement-list';
import { NowNext } from '@/ui/home/now-next';
import { EditIcon, TrashIcon } from '@/ui/icons';
import { ImageViewer, PageImage, type ViewerImage } from '@/ui/components/page-image';

// A drawn sample, so the gallery needs no file.
// eslint-disable-next-line leetnet/no-untranslated-text -- SVG markup, not text for people
const sampleImage = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="480" height="160"><rect width="480" height="160" fill="#5a6b8c"/><circle cx="120" cy="80" r="48" fill="#d8c47a"/></svg>')}`;

// Every building block with its variants and states, once per skin. The sample data is fixed, so the
// screenshot comparison (tests/browser/component-gallery.test.ts) sees the same page every time.
export function ComponentGallery() {
  return (
    <div className="gallery">
      {skins.map((skin) => <SkinSection key={skin.id} skin={skin.id} label={skin.label} />)}
    </div>
  );
}

function SkinSection({ skin, label }: { skin: SkinId; label: string }) {
  const titleId = `gallery-${skin}`;
  const texts = useTexts().gallery;
  const accountTexts = useTexts().account;
  const roles = [
    { value: 'none', label: texts.fields.roles.none },
    { value: 'read', label: texts.fields.roles.read },
    { value: 'write', label: texts.fields.roles.write },
  ] as const;
  const picture: ViewerImage = { src: sampleImage, width: 480, height: 160, alternative: texts.chips.imageAlternative, caption: texts.chips.imageCaption };
  const people = [
    { id: '1', initials: texts.samples.bennoInitials, name: texts.samples.benno, meta: texts.tables.admin },
    { id: '2', initials: texts.samples.tinaInitials, name: texts.samples.tina, meta: texts.tables.member },
    { id: '3', initials: texts.samples.paulInitials, name: texts.samples.paul, meta: texts.tables.guest },
  ] as const;
  const modes = [{ value: 'write', label: texts.fields.write }, { value: 'preview', label: texts.fields.preview }] as const;
  const [mode, setMode] = useState<(typeof modes)[number]['value']>('write');
  const [role, setRole] = useState('read');
  const [filter, setFilter] = useState<'all' | 'active'>('all');
  const [repeatable, setRepeatable] = useState([...texts.chips.repeatableSample, '']);
  const [on, setOn] = useState(true);
  const [tab, setTab] = useState<'overview' | 'groups'>('overview');
  const [dialog, setDialog] = useState(false);
  const [conflict, setConflict] = useState(false);
  const comparedSample = [{ label: texts.conflict.field, theirs: texts.conflict.theirs, mine: texts.conflict.mine }];
  const show = useShowToast();

  return (
    <section className="gallery-skin" data-skin={skin} aria-labelledby={titleId}>
      <h2 id={titleId} className="gallery-title">{label}</h2>

      <Block title={texts.buttons.title}>
        <div className="gallery-row">
          <Button variant="primary" type="button">{texts.buttons.primary}</Button>
          <Button type="button">{texts.buttons.secondary}</Button>
          <Button variant="ghost" type="button">{texts.buttons.ghost}</Button>
          <Button variant="danger" type="button">{texts.buttons.delete}</Button>
          <Button type="button" disabled>{texts.buttons.disabled}</Button>
          <Button type="button" aria-pressed>{texts.buttons.pressed}</Button>
          <Button type="button" className="gallery-focus">{texts.buttons.focus}</Button>
        </div>
        <div className="gallery-row">
          <Button size="sm" type="button">{texts.buttons.small}</Button>
          <Button type="button">{texts.buttons.standard}</Button>
          <Button size="lg" variant="primary" type="button">{texts.buttons.large}</Button>
          <IconButton label={texts.buttons.edit}><EditIcon /></IconButton>
          <IconButton label={texts.buttons.remove} variant="danger"><TrashIcon /></IconButton>
          <IconButton label={texts.buttons.locked} disabled><TrashIcon /></IconButton>
        </div>
      </Block>

      <Block title={texts.fields.title}>
        <div className="gallery-columns">
          <FormField id={`${skin}-name`} label={texts.fields.name} defaultValue={texts.fields.nameValue} help={texts.fields.nameHelp} />
          <FormField id={`${skin}-room`} label={texts.fields.room} placeholder={texts.fields.roomPlaceholder} />
          <FormField id={`${skin}-error`} label={texts.fields.nickname} defaultValue={texts.fields.nicknameValue} error={texts.fields.nicknameError} />
          <FormField id={`${skin}-off`} label={texts.fields.locked} defaultValue={texts.fields.lockedValue} disabled />
          <Select id={`${skin}-role`} label={texts.fields.access} options={roles} value={role} onChange={setRole} />
        </div>
        <div className="gallery-row">
          <Switch label={texts.fields.notifications} checked={on} onChange={setOn} />
          <Switch label={texts.fields.locked} checked={false} onChange={() => undefined} disabled />
          <Segmented label={texts.fields.view} options={modes} value={mode} onChange={setMode} />
        </div>
        <div className="gallery-row">
          <label><input type="checkbox" defaultChecked /> {texts.fields.checked}</label>
          <label><input type="checkbox" /> {texts.fields.free}</label>
          <label><input type="checkbox" className="gallery-focus" /> {texts.fields.focus}</label>
          <label><input type="checkbox" defaultChecked disabled /> {texts.fields.lockedOn}</label>
          <label><input type="checkbox" disabled /> {texts.fields.lockedOff}</label>
        </div>
        <div className="gallery-row">
          <label><input type="radio" name={`${skin}-choice`} defaultChecked /> {texts.fields.chosen}</label>
          <label><input type="radio" name={`${skin}-choice`} /> {texts.fields.otherChoice}</label>
          <label><input type="radio" disabled /> {texts.fields.locked}</label>
        </div>
      </Block>

      <Block title={texts.chips.title}>
        <Chips label={texts.chips.groups}>
          <Chip>{texts.chips.organisation}</Chip>
          <GroupChip color="blue">{texts.chips.tournament}</GroupChip>
          <GroupChip color="red">{texts.chips.admins}</GroupChip>
          <GroupChip color="green" remove={{ label: texts.chips.removeFromKitchen, onRemove: () => undefined }}>{texts.chips.kitchen}</GroupChip>
        </Chips>
        <ColorSwatches name={`${skin}-group-color`} defaultValue="neutral" />
        <div className="gallery-row">
          <FilterMenu label={texts.chips.status} value={filter} onChange={setFilter}
            options={[{ value: 'all', label: texts.chips.all }, { value: 'active', label: texts.chips.active }]} />
        </div>
        <div className="gallery-row">
          <Badge>{texts.chips.neutral}</Badge>
          <Badge tone="accent">3</Badge>
          <Badge tone="success">{texts.chips.active}</Badge>
          <Badge tone="warning">{texts.chips.withdrawn}</Badge>
          <Badge tone="danger">{texts.chips.blocked}</Badge>
          <StatusDot tone="success">{texts.chips.connected}</StatusDot>
          <StatusDot tone="warning">{texts.chips.interrupted}</StatusDot>
          <StatusDot tone="danger">{texts.chips.signedOut}</StatusDot>
          <StatusDot>{texts.chips.unknown}</StatusDot>
        </div>
        <p className="gallery-row" aria-label={texts.chips.mentions}>
          {texts.chips.mentionText} <Mention id="1" nickname={texts.samples.tina} /> {texts.chips.mentionOwnText} <Mention id="2" own nickname={texts.samples.paul} />
        </p>
        <div className="gallery-row" aria-label={texts.chips.reactions}>
          <ReactionBar ownId="2" onToggle={() => undefined} reactions={[{ emoji: '\u{1F44D}', accounts: [{ id: '2', nickname: texts.samples.paul }] }]} />
          <ReactionChips ownId="2" onToggle={() => undefined} reactions={[
            { emoji: '\u{1F44D}', accounts: [{ id: '1', nickname: texts.samples.tina }, { id: '2', nickname: texts.samples.paul }] },
            { emoji: '\u{1F389}', accounts: [{ id: '1', nickname: texts.samples.tina }] },
          ]} />
        </div>
        <RepeatableFields id="gallery-repeatable" legend={texts.chips.repeatable} values={repeatable} onChange={setRepeatable} min={2} max={4}
          maxLength={100} label={texts.chips.repeatableOption} removeLabel={texts.chips.repeatableRemove} addLabel={texts.chips.repeatableAdd} />
        <ResultBars voters={4} rows={[
          { id: '1', label: texts.chips.repeatableSample[0] ?? '', votes: 3, own: true },
          { id: '2', label: texts.chips.repeatableSample[1] ?? '', votes: 1, own: false },
        ]} />
        <ImageViewer images={[picture]}>
          <PageImage image={picture} alternative={picture.alternative} size="small" position={0} />
        </ImageViewer>
        <PageImage image={null} alternative={texts.chips.imageAlternative} size="small" position={null} />
        <div className="gallery-screen">
          <ScreenSlide label={texts.chips.screenLabel}>
            <ScreenEntry overline={texts.chips.screenOverline} title={texts.chips.screenTitle} meta={texts.chips.screenMeta} />
          </ScreenSlide>
        </div>
        <div className="gallery-screen">
          <ScreenSlide label={texts.chips.screenPoll}>
            <ScreenEntry title={texts.chips.screenQuestion} options={[texts.chips.screenFirstOption, texts.chips.screenSecondOption]} />
          </ScreenSlide>
        </div>
        <div className="gallery-screen">
          <ScreenSlide label={texts.chips.screenPage} heading={texts.chips.screenTitle}>
            <ScreenDocument cut={texts.chips.screenPageCut}><p>{texts.chips.screenPageText}</p></ScreenDocument>
          </ScreenSlide>
        </div>
        <div className="gallery-screen">
          <ScreenSlide label={texts.chips.screenFigures}>
            <ScreenTiles figures={[
              { key: 'online', value: '42', label: texts.chips.screenFigureLabel },
              { key: 'files', value: '17', label: texts.chips.screenFileLabel, detail: texts.chips.screenFigureDetail },
            ]} />
          </ScreenSlide>
        </div>
        <div className="gallery-screen">
          <ScreenSlide label={texts.chips.screenTournament} heading={texts.chips.screenTitle}>
            <ScreenTree words={{ open: texts.chips.screenOpen, winner: texts.chips.screenWinner }} rounds={[{
              label: texts.chips.screenRound, thirdPlace: null, matches: [{
                id: '1', home: { name: texts.samples.tina, score: 2, won: true },
                away: { name: null, score: null, won: false },
              }],
            }]} />
          </ScreenSlide>
        </div>
        <div className="gallery-screen">
          <ScreenSlide label={texts.chips.screenTournament}>
            <ScreenTables label={texts.chips.screenRound} more={null}
              columns={[{ short: '#', long: '#' }, { short: texts.chips.screenFigureLabel, long: texts.chips.screenFigureLabel }]}
              tables={[{ label: texts.chips.screenRound, rows: [{ place: 1, name: texts.samples.tina, values: [] }] }]} />
          </ScreenSlide>
        </div>
        <div className="gallery-screen">
          <ScreenSlide label={texts.chips.screenResults}>
            <ScreenResults label={texts.chips.screenResults} winner={texts.chips.screenWinner} results={[{
              id: '1', home: texts.samples.tina, away: texts.chips.screenOpen, homeScore: 3, awayScore: 1,
              tournament: texts.chips.screenTitle, age: texts.chips.screenResultAge,
            }]} />
          </ScreenSlide>
        </div>
        <ScreenBar label={texts.chips.screenFigures} figures={[{ key: 'online', value: '42', label: texts.chips.screenFigureLabel }]} />
        <div className="gallery-suggestions">
          <SuggestionList id="gallery-suggestions" label={texts.chips.suggestions} active={0} onPick={() => undefined} people={[
            { id: '1', nickname: texts.samples.tina, firstName: texts.samples.tina, lastName: '', initials: texts.samples.tinaInitials, isAdmin: false },
            { id: '2', nickname: texts.samples.paul, firstName: texts.samples.paul, lastName: '', initials: texts.samples.paulInitials, isAdmin: true },
          ]} />
        </div>
        <div className="gallery-row">
          <Avatar id={0} size="sm">{texts.samples.bennoInitials}</Avatar>
          <Avatar id={1}>{texts.samples.tinaInitials}</Avatar>
          <Avatar id={2}>{texts.samples.paulInitials}</Avatar>
          <Avatar id={3} size="lg">{texts.samples.otherInitials}</Avatar>
          <Avatar>#</Avatar>
          <span className="avatar avatar-color-2"><span aria-hidden="true">{texts.samples.tinaInitials}</span><span className="online-dot" role="img" aria-label={accountTexts.presence.online} /></span>
        </div>
      </Block>

      <Block title={texts.tables.title}>
        <table className="data-table">
          <thead>
            <tr><th scope="col">{texts.tables.room}</th><th scope="col">{texts.tables.members}</th><th scope="col">{texts.tables.actions}</th></tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">{texts.tables.general}</th>
              <td>12</td>
              <td>
                <RowMenu name={texts.tables.general}>
                  <li><button type="button">{texts.tables.rename}</button></li>
                  <li><button type="button">{texts.tables.delete}</button></li>
                </RowMenu>
              </td>
            </tr>
          </tbody>
        </table>
        <div className="gallery-row">
          {(['archive', 'text', 'pdf', 'video', 'image', 'program', 'other'] as const).map((kind) => <FileTypeTile key={kind} kind={kind} />)}
        </div>
        <div className="gallery-split">
          <ul className="list-rows" aria-label={texts.tables.people}>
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
          <DetailPanel title={texts.samples.tina} avatar={<Avatar id={2} size="lg">{texts.samples.tinaInitials}</Avatar>}
            status={<StatusDot tone="success">{texts.chips.active}</StatusDot>} onClose={() => undefined}
            properties={[
              { term: texts.tables.nickname, value: 'Tina' },
              { term: texts.tables.groups, value: <Chips label={texts.tables.groupsOf}><Chip>{texts.tables.tournament}</Chip></Chips> },
            ]}
            actions={<><Button type="button">{texts.tables.resetPassword}</Button><Button variant="danger" type="button">{texts.tables.deleteAccount}</Button></>} />
        </div>
      </Block>

      <Block title={texts.tabs.title}>
        <Tabs label={texts.tabs.rights} value={tab} onChange={setTab} tabs={[
          { value: 'overview', label: texts.tabs.overview, content: <p>{texts.tabs.overviewText}</p> },
          { value: 'groups', label: texts.tabs.groups, content: <p>{texts.tabs.groupsText}</p> },
        ]} />
        <TabLinks label={texts.tabs.views} current="overview" links={[
          { key: 'overview', href: '#', label: texts.tabs.overview },
          { key: 'groups', href: '#', label: texts.tabs.groups },
        ]} />
        <div className="gallery-row">
          <DisclosureMenu label={texts.tabs.menu} buttonClassName="button">
            <li><a href="#">{texts.tabs.myAccount}</a></li>
            <li><button type="button">{texts.tabs.signOut}</button></li>
          </DisclosureMenu>
        </div>
      </Block>

      <Block title={texts.messages.title}>
        <Notice kind="success">{texts.messages.saved}</Notice>
        <Notice kind="error">{texts.messages.saveFailed}</Notice>
        <Notice kind="info">{texts.messages.noAccounts}</Notice>
        <Toast kind="success" text={texts.messages.uploaded} />
        <Toast kind="error" text={texts.messages.uploadFailed} onClose={() => undefined} />
        <div className="dialog dialog-sm">
          <h3 className="dialog-title">{texts.messages.deleteTitle}</h3>
          <p>{texts.messages.deleteText}</p>
          <Notice kind="error">{texts.messages.deleteFailed}</Notice>
          <div className="dialog-actions">
            <Button variant="ghost" type="button">{texts.messages.cancel}</Button>
            <Button variant="danger" type="button">{texts.messages.deleteConfirm}</Button>
          </div>
        </div>
        <div className="gallery-row">
          <Button type="button" onClick={() => setDialog(true)}>{texts.messages.openDialog}</Button>
          <Button type="button" onClick={() => show('success', texts.messages.saved)}>{texts.messages.showToast}</Button>
        </div>
        <Dialog open={dialog} size="sm" title={texts.messages.dialogTitle} onClose={() => setDialog(false)}>
          <p>{texts.messages.dialogText}</p>
          <div className="dialog-actions">
            <Button type="button" onClick={() => setDialog(false)}>{texts.messages.cancel}</Button>
          </div>
        </Dialog>
      </Block>

      <Block title={texts.conflict.title}>
        <VersionComparison fields={comparedSample} />
        <KeptInput takeFocus={false} fields={[{ label: texts.conflict.field, value: texts.conflict.mine }]} onHide={() => undefined} />
        <div className="gallery-row">
          <Button type="button" onClick={() => setConflict(true)}>{texts.conflict.open}</Button>
        </div>
        {conflict && (
          <VersionConflictDialog changedBy={texts.samples.tina} changedAt="2026-12-11T14:42:00Z" comparison={comparedSample}
            onLoad={() => setConflict(false)} onOverwrite={() => setConflict(false)} onClose={() => setConflict(false)} />
        )}
      </Block>

      <Block title={texts.header.title}>
        <ViewHeader level={2} crumbs={[{ label: texts.header.admin }, { label: texts.header.pages, href: '#' }, { label: texts.header.editPage }]}
          title={texts.header.editPage} badge={<Badge tone="success">{texts.header.active}</Badge>}
          action={<Button type="button" size="sm">{texts.header.edit}</Button>}>
          <p className="content-meta">{texts.header.meta}</p>
        </ViewHeader>
        <Card title={texts.header.security} titleId={`${skin}-card`}>
          <FormField id={`${skin}-card-password`} label={texts.header.newPassword} type="password" />
          <div className="gallery-row">
            <Button type="button" variant="primary">{texts.header.changePassword}</Button>
            <Button type="button">{texts.messages.cancel}</Button>
            <Badge>{texts.chips.neutral}</Badge>
          </div>
        </Card>
      </Block>

      <Block title={texts.home.title}>
        <NowNext
          now={{ titles: texts.home.running, detail: texts.home.runningDetail, href: '#' }}
          next={{ time: '18:00', startsIn: texts.home.startsIn, title: texts.home.next, location: texts.home.place, href: '#' }} />
        <AnnouncementList headingLevel={3} announcements={[{
          id: `${skin}-sample`, title: texts.home.announcement, excerpt: texts.home.excerpt, authorId: '2',
          authorName: texts.samples.tina, authorInitials: texts.samples.tinaInitials, commentCount: 2, unread: true, pollVoters: 12,
          publishedAt: '2026-05-03T12:00:00Z', publishedExact: texts.home.published, publishedAge: texts.home.published,
          audience: [{ id: '1', name: texts.home.group, color: 'orange' }],
        }]} />
      </Block>

      <Block title={texts.log.title}>
        <LogList label={texts.log.list} lines={[
          { id: '2', at: '2026-12-27T17:30:05Z', time: '2026-12-27 18:30:05', actor: texts.samples.tina, action: 'room.deleted', text: 'Deleted room "Turniere" (#3) with 12 messages' },
          { id: '1', at: '2026-12-27T12:00:00Z', time: '2026-12-27 13:00:00', actor: '–', action: 'backup.created', text: 'Created the backup "leetnet-2026-12-27-1300-auto.tar"' },
        ]} />
      </Block>

      <Block title={texts.empty.title}>
        <div className="gallery-columns">
          <EmptyState action={<Button variant="primary" type="button">{texts.empty.upload}</Button>}>{texts.empty.noFiles}</EmptyState>
          <EmptyState kind="forbidden">{texts.empty.forbidden}</EmptyState>
          <EmptyState kind="error" role="status" action={<Button type="button">{texts.empty.retry}</Button>}>{texts.empty.loadFailed}</EmptyState>
          <EmptyState kind="done" title={texts.empty.allRead}>{texts.empty.allReadText}</EmptyState>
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

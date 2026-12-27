// What `npm run perf` measures: every page and every HTTP entry that can be called repeatedly.
import type { TargetKind } from './budgets';

export type Ids = {
  room: string; busyRoom: string; conversationPartner: string; announcement: string; pollOption: string; page: string; subpage: string;
  pageImage: string;
  category: string; file: string; scheduleItem: string; knockout: string; groups: string; league: string;
  leaderboard: string; team: string; open: string; account: string; participants: string[];
};

export type Role = 'admin' | 'participant' | 'anonymous';

export type Target = {
  name: string;
  kind: TargetKind;
  role: Role;
  method?: string;
  path: string | ((run: number) => string);
  body?: (run: number) => FormData | URLSearchParams | string;
  json?: boolean;
  // Accepted statuses; a page is expected to answer 200.
  expect?: number[];
  login?: true;
};

const page = (name: string, path: string, role: Role = 'participant', expect?: number[]): Target => ({ name, kind: 'page', role, path, expect });
const read = (name: string, path: string, role: Role = 'participant'): Target => ({ name, kind: 'read', role, path });
const form = (fields: Record<string, string>) => () => new URLSearchParams(fields);

export function targets(ids: Ids): Target[] {
  const tournament = (id: string, part = '') => `/tournaments/${id}${part}`;
  return [
    page('/', '/'),
    page('/account', '/account'),
    page('/https', '/https'),
    read('GET /health', '/health', 'anonymous'),
    page('/announcements', '/announcements'),
    page('/announcements/[id]', `/announcements/${ids.announcement}`),
    page('/announcements/withdrawn', '/announcements/withdrawn', 'admin'),
    page('/announcements/new', '/announcements/new', 'admin'),
    page('/announcements/[id]/edit', `/announcements/${ids.announcement}/edit`, 'admin'),
    page('/chat', '/chat'),
    page('/chat/rooms/[id] (Allgemein)', `/chat/rooms/${ids.busyRoom}`),
    page('/chat/rooms/[id] (Raum)', `/chat/rooms/${ids.room}`),
    page('/chat/direct/[accountId]', `/chat/direct/${ids.conversationPartner}`),
    page('/files', '/files'),
    page('/files/categories/[id]', `/files/categories/${ids.category}`),
    page('/pages/all', '/pages/all'),
    page('/pages/[id]', `/pages/${ids.page}`),
    page('/pages/[id] (Unterseite)', `/pages/${ids.subpage}`),
    page('/pages/new', '/pages/new', 'admin'),
    page('/pages/[id]/edit', `/pages/${ids.page}/edit`, 'admin'),
    page('/people/[accountId]', `/people/${ids.account}`),
    page('/schedule', '/schedule'),
    page('/screen', '/screen', 'admin'),
    page('/tournaments', '/tournaments'),
    page('/tournaments/new', '/tournaments/new', 'admin'),
    ...['', '/bracket', '/info', '/participants', '/edit'].map((part) => page(`/tournaments/[id]${part} (K.-o.)`, tournament(ids.knockout, part), 'admin')),
    page('/tournaments/[id]/groups', tournament(ids.groups, '/groups'), 'admin'),
    page('/tournaments/[id]/table', tournament(ids.league, '/table'), 'admin'),
    page('/tournaments/[id]/leaderboard', tournament(ids.leaderboard, '/leaderboard'), 'admin'),
    page('/tournaments/[id]/participants (Team)', tournament(ids.team, '/participants'), 'admin'),
    page('/tournaments/[id] (offen)', tournament(ids.open)),
    page('/admin', '/admin', 'admin', [200, 307, 308]),
    ...['settings', 'participants', 'participants/import', 'permissions', 'permissions/groups', 'chat-rooms', 'files', 'files/downloads',
      'files/uploads', 'pages', 'pages/new', 'announcements', 'announcements/new', 'screen', 'log'].map((path) => page(`/admin/${path}`, `/admin/${path}`, 'admin')),
    page('/admin/pages/[id]/edit', `/admin/pages/${ids.page}/edit`, 'admin'),
    page('/admin/announcements/[id]/edit', `/admin/announcements/${ids.announcement}/edit`, 'admin'),

    read('GET /admin/log/entries', '/admin/log/entries', 'admin'),
    read('GET /admin/log/entries (Suche)', '/admin/log/entries?kind=account&search=disabled', 'admin'),
    read('GET /chat/list', '/chat/list'),
    read('GET /chat/people', '/chat/people'),
    read('GET /chat/unread', '/chat/unread'),
    read('GET /notifications', '/notifications'),
    read('GET /chat/rooms/[id]/messages (Allgemein)', `/chat/rooms/${ids.busyRoom}/messages`),
    read('GET /chat/rooms/[id]/mentionable', `/chat/rooms/${ids.busyRoom}/mentionable`),
    read('GET /chat/direct/[accountId]/messages', `/chat/direct/${ids.conversationPartner}/messages`),
    read('GET /announcements/list', '/announcements/list'),
    read('GET /announcements/[id]/poll', `/announcements/${ids.announcement}/poll`),
    read('GET /files/cards', `/files/cards?id=${ids.file}&id=${ids.category}`),
    read('GET /schedule/list', '/schedule/list'),
    read('GET /screen/data', '/screen/data', 'admin'),
    read('GET /tournaments/list', '/tournaments/list'),
    read('GET /tournaments/[id]/data (K.-o.)', tournament(ids.knockout, '/data')),
    read('GET /tournaments/[id]/data (Team)', tournament(ids.team, '/data')),
    read('GET /pages/images/[id] (1 KB)', `/pages/images/${ids.pageImage}`),
    { name: 'GET /logo', kind: 'read', role: 'anonymous', path: '/logo?v=0' },
    read('GET /admin/api/downloads', '/admin/api/downloads', 'admin'),
    { name: 'GET /files/[id]/download-slot', kind: 'read', role: 'participant', path: `/files/${ids.file}/download-slot` },
    read('GET /files/[id] (download, 1 KB, served before Next.js)', `/files/${ids.file}`),

    { name: 'POST /login', kind: 'write', role: 'anonymous', method: 'POST', path: '/login', login: true, expect: [303, 302, 307] },
    { name: 'POST /announcements/[id]/comments', kind: 'write', role: 'participant', method: 'POST', path: `/announcements/${ids.announcement}/comments`, body: form({ body: 'Messkommentar' }) },
    { name: 'POST /notifications/read', kind: 'write', role: 'participant', method: 'POST', path: '/notifications/read', json: true,
      body: () => JSON.stringify({ entries: [{ kind: 'announcement', id: ids.announcement }] }) },
    { name: 'PUT /chat/rooms/[id]/favorite', kind: 'write', role: 'participant', method: 'PUT', path: `/chat/rooms/${ids.room}/favorite` },
    { name: 'DELETE /chat/rooms/[id]/favorite', kind: 'write', role: 'participant', method: 'DELETE', path: `/chat/rooms/${ids.room}/favorite` },
    { name: 'POST /account/online-status', kind: 'write', role: 'participant', method: 'POST', path: '/account/online-status', body: (run) => new URLSearchParams({ status: run % 2 ? 'off' : 'on' }) },
    { name: 'POST /account/sound', kind: 'write', role: 'participant', method: 'POST', path: '/account/sound', body: (run) => new URLSearchParams({ sound: run % 2 ? 'on' : 'off' }) },
    { name: 'POST /language', kind: 'write', role: 'participant', method: 'POST', path: '/language', body: (run) => new URLSearchParams({ language: run % 2 ? 'en' : 'de' }) },
    { name: 'POST /schedule/items', kind: 'write', role: 'admin', method: 'POST', path: '/schedule/items', expect: [201],
      body: (run) => new URLSearchParams({ title: `Messpunkt ${run}`, startsAt: `2030-06-${String(1 + run % 28).padStart(2, '0')}T${String(8 + run % 12).padStart(2, '0')}:00`, endsAt: '', location: 'Halle', description: '' }) },
    { name: 'POST /announcements/[id]/poll/vote', kind: 'write', role: 'participant', method: 'POST', path: `/announcements/${ids.announcement}/poll/vote`, body: form({ option: ids.pollOption }) },
    { name: 'POST /announcements/[id]/poll/close', kind: 'write', role: 'admin', method: 'POST', path: `/announcements/${ids.announcement}/poll/close` },
  ];
}

// Entries that change something only once or need several steps; the report lists them as not measured.
export const notMeasured = [
  'POST /announcements/create, /pages (the editor forms), /pages/images (writes a content), /tournaments/items and /tournaments/[id]/actions',
  'DELETE of comments, messages and groups, PATCH of uploads, POST /files/uploads (one-off or streaming)',
  'POST /logout, /account/password, /account/nickname, /account/seat, /account/skin and all /admin/api/* writes',
  'Socket.IO events other than chat:send in "Allgemein" (rooms, notifications): the chat burst measures send and delivery only',
];

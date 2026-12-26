// The example party "ColdOak LAN" of the development database and of the documentation screenshots. The party and all
// people are invented, and the surnames are chosen to sound like it. What users write stays as written in the app, so
// the English screenshots need the same party written in English.
import { png } from '../fixtures/images';
import type { Language } from '../../src/domain/i18n/languages';

export const demoPartyName = 'ColdOak LAN';

// An acorn, 64 × 64 px.
export const demoLogo = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAB5ElEQVR42u2Zv0vDUBDH81+5lGIQqqKU0kqGLEUEqQjt0MWh/kCU6txBcNIto+DiJK7O7u7+F34hUEIFbe7d9xL14JakL/e+n5fLu3fXqNla+dUWOYADOIADOEBNAR6ud+bmAA7gAA5gANDrNkZ7a5ejzdnRdnbRLQLgEjfxEwZgWL0A0qQJZQuKvzcMxiN4sGKAQT++P+ssr/ur4XE4qQAAYYCQCJFeNLgSx1UkW3gt6UWTvYrSACeH6wz1ucE5FwB7CE99bpiCBYBNg60+t1K7UwmA20nbBgAT6QPspqs26nPDdMoAyDuWAJhOGSAwYQkSnDKApfpS579/A+BdidoAfLxOqeYAfx7g/eWcpx7O6QDP2ZgHAOd0gMe7IQ8AzukAs2mfBwDndIDB/hYPAM7pABvtBg8Azi0yMek7FnzBQoCr05QBALdGAKQoEsSP/DCX3RzoqodD285cEusCwKH1cVrxJYiXPwgAIatyLoITWfQrFDTjYSccAE6qrMgCAykkeNRKSjFDuHq1mljAoKJes6hHHl3ym8YwWdLl/8mXxD++CgwQb/lGbRXowwK/PR0XdeMSN3Wlc/tCC6maIZ3e2JrXboI6qxYAyK+IHFhIoq24tYgsG5hovTfqAA7gAA7AtU+FJZmL8I0fpAAAAABJRU5ErkJggg==', 'base64');

// The account without rights beyond those of everyone, so no organizer buttons show.
export const demoParticipant = 'Jule';

export type DemoGroup = 'tournament' | 'kitchen' | 'network' | 'orga';

export const demoGroups: Record<DemoGroup, { de: string; en: string; color: string; grants: string[] }> = {
  tournament: {
    de: 'Turnierleitung', en: 'Tournament crew', color: 'green',
    grants: ['announcements.publish', 'schedule.manage', 'tournaments.manage', 'pages.publish'],
  },
  kitchen: { de: 'Küche', en: 'Kitchen', color: 'orange', grants: ['announcements.publish'] },
  network: { de: 'Netzwerk', en: 'Network', color: 'blue', grants: [] },
  orga: { de: 'Orga', en: 'Organisers', color: 'purple', grants: ['announcements.publish', 'schedule.manage'] },
};

// Accounts 2 to 30 in this order; account 1 is the built-in Admin. Screenshots refer to the first twelve by their id.
export const demoPeople: [nickname: string, firstName: string, lastName: string, seat: string, groups: DemoGroup[]][] = [
  [demoParticipant, 'Julia', 'Funkelkiesel', 'A3', ['network']],
  ['Tobi', 'Tobias', 'Nebelzwirn', 'A4', ['tournament']],
  ['Kabelsalat', 'Katharina', 'Kupferlicht', 'A1', ['network']],
  ['Pixel', 'Paul', 'Wolkenschraub', 'B1', []],
  ['Nova', 'Nora', 'Sternkabel', 'B2', ['kitchen']],
  ['Byte', 'Benedikt', 'Quarzfeder', 'B3', ['network']],
  ['Mimi', 'Miriam', 'Silberkeks', 'B4', ['kitchen']],
  ['Rocket', 'Robin', 'Donnerwaffel', 'C1', []],
  ['Sushi', 'Susanne', 'Glimmerfuchs', 'C2', []],
  ['Hex', 'Henrik', 'Moosfunkel', 'C3', []],
  ['Lumi', 'Luisa', 'Tannenbyte', 'C4', []],
  ['Domi', 'Dominik', 'Frostwimpel', 'C5', []],
  ['Bea', 'Beatrice', 'Ampelstern', 'A2', ['orga']],
  ['Kalle', 'Karl', 'Zahnradmeer', 'A5', ['orga']],
  ['Fussel', 'Franziska', 'Lötkolbe', 'A6', []],
  ['Glitch', 'Gregor', 'Pufferwald', 'B5', []],
  ['Momo', 'Monika', 'Sonnenport', 'B6', []],
  ['Zappel', 'Zoe', 'Kistenfunk', 'C6', []],
  ['Turbo', 'Torsten', 'Blinklicht', 'D1', []],
  ['Wombat', 'Werner', 'Keksantenne', 'D2', []],
  ['Fizz', 'Felix', 'Brausekern', 'D3', []],
  ['Olli', 'Oliver', 'Mondschalter', 'D4', []],
  ['Pepper', 'Petra', 'Nachtkabel', 'D5', []],
  ['Jonsi', 'Jonas', 'Eiswürfel', 'D6', []],
  ['Kiwi', 'Kira', 'Regenbit', 'E1', []],
  ['Ping', 'Philipp', 'Wackelstecker', 'E2', []],
  ['Sven', 'Sven', 'Tastenhuber', 'E3', []],
  ['Lotte', 'Charlotte', 'Zimtrouter', 'E4', []],
  ['Uwe', 'Uwe', 'Lampenschein', 'E5', []],
];

type Texts = (de: string, en: string) => string;
export const textsIn = (language: Language): Texts => (de, en) => (language === 'de' ? de : en);

// Drawn for the demo, a few KB each; shown below the text of its page.
type PageImage = { name: string; alternative: string; caption: string; size?: 'medium' | 'small'; content: Buffer };

type Color = readonly [number, number, number];
// Rectangles as left, top, width, height and colour, drawn in order over a light ground.
const drawing = (width: number, height: number, shapes: [number, number, number, number, Color][]) =>
  png(width, height, (x, y) => [...shapes].reverse().find(([left, top, w, h]) => x >= left && x < left + w && y >= top && y < top + h)?.[4]
    ?? [236, 238, 242]);

const wall: Color = [58, 64, 80];
const table: Color = [96, 126, 200];
const accent: Color = [226, 128, 70];
const cable: Color = [120, 128, 140];

// Walls with an entrance, four rows of tables and the counter.
const hallPlan = () => drawing(720, 420, [
  [20, 20, 680, 10, wall], [20, 390, 680, 10, wall], [20, 20, 10, 380, wall], [690, 20, 10, 380, wall],
  [320, 390, 80, 10, accent], [560, 50, 110, 50, accent],
  ...[80, 160, 240, 320].map((top): [number, number, number, number, Color] => [70, top, 440, 34, table]),
]);

// A central switch with a cable to each of four table switches.
const networkPlan = () => drawing(720, 320, [
  [356, 80, 8, 90, cable], [90, 166, 540, 8, cable], ...[90, 270, 442, 622].map((left): [number, number, number, number, Color] => [left, 170, 8, 70, cable]),
  [300, 40, 120, 56, accent],
  ...[44, 224, 396, 576].map((left): [number, number, number, number, Color] => [left, 236, 100, 44, table]),
]);

type Page = { title: string; body: string; image?: PageImage; navigation?: boolean; readers?: DemoGroup[]; children?: Omit<Page, 'navigation' | 'children' | 'image'>[] };

export const demoPages = (t: Texts): Page[] => [
  {
    title: t('Anreise', 'Getting here'), navigation: true,
    body: t(
      '## Anfahrt\n\nDie Halle liegt am **Nordring 12**, fünf Minuten vom Bahnhof.\n\n- Parken hinter der Halle\n- Einlass ab Freitag 16 Uhr\n- Bitte bringt eure eigene Mehrfachsteckdose mit',
      '## Directions\n\nThe hall is at **Nordring 12**, five minutes from the station.\n\n- Parking behind the hall\n- Doors open Friday at 4 PM\n- Please bring your own power strip'),
    image: {
      name: 'hallenplan.png', content: hallPlan(),
      alternative: t('Hallenplan mit vier Tischreihen, Theke und Eingang', 'Floor plan with four rows of tables, the counter and the entrance'),
      caption: t('Die Halle von oben', 'The hall from above'),
    },
    children: [{ title: t('Schlafplätze', 'Where to sleep'), body: t('Feldbetten stehen im Nebenraum.', 'Camp beds are in the side room.') }],
  },
  {
    title: t('Netzwerk', 'Network'), navigation: true,
    body: t('Jeder Platz hat einen Gigabit-Port. Bitte keine eigenen Router anschließen.', 'Every seat has a gigabit port. Please do not connect your own routers.'),
    image: {
      name: 'netzplan.png', content: networkPlan(), size: 'medium',
      alternative: t('Netzplan: ein zentraler Switch versorgt vier Tisch-Switches', 'Network plan: one central switch feeds four table switches'),
      caption: t('Vom Hauptswitch zu den Tischreihen', 'From the main switch to the rows'),
    },
    children: [{
      title: t('Spieleserver', 'Game servers'),
      body: t(
        '## Adressen\n\n| Spiel | Adresse | Plätze |\n| --- | --- | --- |\n| Counter-Strike 1.6 | `10.0.0.10:27015` | 16 |\n| OpenTTD | `10.0.0.11:3979` | 12 |\n\nVerbinden in der Konsole:\n\n```\nconnect 10.0.0.10:27015\n```',
        '## Addresses\n\n| Game | Address | Slots |\n| --- | --- | --- |\n| Counter-Strike 1.6 | `10.0.0.10:27015` | 16 |\n| OpenTTD | `10.0.0.11:3979` | 12 |\n\nConnect from the console:\n\n```\nconnect 10.0.0.10:27015\n```'),
    }],
  },
  {
    title: t('Turnierregeln', 'Tournament rules'), navigation: true,
    body: t(
      '## Allgemein\n\n1. Anmeldung bis zum Ende der Frist\n2. Beide Seiten melden das Ergebnis\n3. Wer nach zehn Minuten fehlt, verliert kampflos',
      '## General\n\n1. Register before the deadline\n2. Both sides report the result\n3. A side missing after ten minutes forfeits'),
    children: [
      { title: 'Mario Kart 8', body: t('150 ccm, alle Items, vier Rennen je Runde.', '150 cc, all items, four races per round.') },
      { title: 'Rocket League', body: t('3 gegen 3, fünf Minuten, Best of 3.', '3 versus 3, five minutes, best of 3.') },
    ],
  },
  {
    title: t('Orga-Notizen', 'Organiser notes'), navigation: true, readers: ['orga'],
    body: t('## Schichten\n\n| Zeit | Theke | Einlass |\n| --- | --- | --- |\n| Freitag | Bea | Kalle |\n| Samstag | Kalle | Bea |',
      '## Shifts\n\n| Time | Counter | Entrance |\n| --- | --- | --- |\n| Friday | Bea | Kalle |\n| Saturday | Kalle | Bea |'),
  },
];

type Announcement = {
  // A nickname, or the built-in Admin.
  author: string;
  title: string;
  body: string;
  minutesAgo: number;
  audience?: DemoGroup[];
  comments?: [author: string, text: string, minutesAgo: number][];
  poll?: DemoPoll;
};

// `endsIn` is in minutes from the time of filling, negative for a poll that is over. A vote names the positions of the
// chosen answers.
type DemoPoll = {
  question: string; options: string[]; multiple?: boolean; endsIn: number; votes: [voter: string, ...positions: number[]][];
};

// Newest last. The last three are the ones the home page of the screenshots shows.
export const demoAnnouncements = (t: Texts): Announcement[] => [
  { author: 'Admin', minutesAgo: 6 * 24 * 60, title: t('Anmeldung ist offen', 'Registration is open'),
    body: t('Sagt Bescheid, ob ihr Feldbetten braucht.', 'Let us know whether you need camp beds.'),
    poll: { question: t('Braucht ihr ein Feldbett?', 'Do you need a camp bed?'), options: [t('Ja', 'Yes'), t('Nein', 'No')], endsIn: -4 * 24 * 60,
      votes: [['Pixel', 0], ['Nova', 1], ['Byte', 1], ['Mimi', 0], ['Rocket', 1], ['Hex', 0], ['Lumi', 1]] } },
  { author: 'Kalle', minutesAgo: 5 * 24 * 60, title: t('Aufbauhilfe gesucht', 'Help needed for setup'),
    body: t('Am Freitag ab **12 Uhr** bauen wir Tische und Netzwerk auf.', 'On Friday we set up tables and network from **12 noon**.'),
    comments: [['Pixel', t('Bin ab 13 Uhr da.', 'I will be there from 1 PM.'), 5 * 24 * 60 - 40]] },
  { author: 'Bea', minutesAgo: 3 * 24 * 60, title: t('Schichtplan für die Orga', 'Shift plan for organisers'), audience: ['orga'],
    body: t('Der Plan steht unter „Orga-Notizen“.', 'The plan is in "Organiser notes".') },
  { author: 'Nova', minutesAgo: 2 * 24 * 60, title: t('Einkaufsliste Küche', 'Kitchen shopping list'), audience: ['kitchen'],
    body: t('- Kaffee\n- Brötchen\n- Grillkohle', '- Coffee\n- Rolls\n- Charcoal') },
  { author: 'Admin', minutesAgo: 30 * 60, title: t('Mitbringen nicht vergessen', 'Do not forget to bring'),
    body: t('Netzwerkkabel, Mehrfachsteckdose und Kopfhörer.', 'Network cable, power strip and headphones.'),
    poll: { question: t('Was bringt ihr zum Teilen mit?', 'What will you bring to share?'), multiple: true, endsIn: -60,
      options: [t('Snacks', 'Snacks'), t('Getränke', 'Drinks'), t('Ein Brettspiel', 'A board game')],
      votes: [[demoParticipant, 0, 2], ['Byte', 1], ['Hex', 0, 1], ['Sushi', 0], ['Kiwi', 2], ['Uwe', 1]] },
    comments: [
      ['Hex', t('Verleiht jemand einen Monitor?', 'Can anyone lend a monitor?'), 29 * 60],
      ['Byte', t('Ich habe einen übrig.', 'I have a spare one.'), 28 * 60],
    ] },
  { author: 'Admin', minutesAgo: 26 * 60, title: t('WLAN nur für Handys', 'Wi-Fi for phones only'),
    body: t('Rechner bitte per Kabel anschließen.', 'Please connect computers by cable.') },
  { author: 'Tobi', minutesAgo: 24 * 60, title: t('Turniere im Überblick', 'Tournaments at a glance'),
    body: t('Gespielt werden Mario Kart, Rocket League und Trackmania.', 'We play Mario Kart, Rocket League and Trackmania.') },
  { author: 'Admin', minutesAgo: 22 * 60, title: t('Willkommen zur ColdOak LAN!', 'Welcome to ColdOak LAN!'),
    body: t('Schön, dass ihr da seid. Das Programm und alle Turniere findet ihr links in der Leiste.',
      'Great to have you here. The schedule and all tournaments are in the sidebar.'),
    poll: { question: t('Welche Turniere wollt ihr morgen?', 'Which tournaments would you like tomorrow?'), multiple: true, endsIn: 20 * 60,
      options: ['Trackmania', 'OpenTTD', 'Worms', 'FlatOut 2'],
      votes: [['Tobi', 0, 2], ['Pixel', 1], ['Nova', 2], ['Byte', 1, 2], ['Mimi', 3], ['Rocket', 0, 3], ['Sushi', 2], ['Hex', 1]] } },
  { author: 'Tobi', minutesAgo: 4 * 60, title: t('Turnierplan steht', 'Tournament plan is up'),
    body: t('Mario Kart läuft bereits, **Rocket League** startet heute um 19 Uhr. Teams bitte vorher anmelden.',
      'Mario Kart is running, **Rocket League** starts at 7 PM tonight. Please register your team before that.') },
  { author: 'Nova', minutesAgo: 25, title: t('Pizzabestellung bis 18 Uhr', 'Pizza orders until 6 PM'),
    body: t('Zettel liegen an der Theke. Geliefert wird gegen **19:30 Uhr**.', 'Order sheets are at the counter. Delivery is around **7:30 PM**.'),
    poll: { question: t('Welche Pizza soll in die große Bestellung?', 'Which pizza goes into the big order?'), endsIn: 140,
      options: ['Margherita', 'Salami', 'Funghi', t('Vegan mit Gemüse', 'Vegan with vegetables')],
      votes: [[demoParticipant, 1], ['Tobi', 1], ['Kabelsalat', 0], ['Pixel', 1], ['Nova', 3], ['Byte', 3], ['Mimi', 0],
        ['Rocket', 2], ['Sushi', 1], ['Hex', 3], ['Lumi', 1]] },
    comments: [
      ['Byte', t('Gibt es auch eine vegane Variante?', 'Is there a vegan option?'), 18],
      ['Mimi', t('Ja, zwei Sorten.', 'Yes, two kinds.'), 15],
    ] },
];

type ScheduleEntry = { title: string; from: number; to: number | null; location: string; description?: string };

// Minutes relative to the time of filling: yesterday up to the day after tomorrow.
export const demoSchedule = (t: Texts): ScheduleEntry[] => [
  { title: t('Aufbau und Einlass', 'Setup and doors open'), from: -(23 * 60 + 40), to: -21 * 60, location: t('Foyer', 'Lobby') },
  { title: t('Frühstück', 'Breakfast'), from: -(6 * 60 + 10), to: -(4 * 60 + 40), location: t('Küche', 'Kitchen') },
  { title: t('Retro-Ecke', 'Retro corner'), from: -40, to: 80, location: t('Nebenraum', 'Side room'),
    description: t('Bringt eure **eigenen Controller** mit.', 'Bring your **own controller**.') },
  { title: t('Grillen', 'Barbecue'), from: 2 * 60 + 20, to: 3 * 60 + 20, location: t('Hof', 'Yard') },
  { title: t('Pizza ist da', 'Pizza arrives'), from: 3 * 60 + 50, to: null, location: t('Theke', 'Counter') },
  { title: t('Filmnacht', 'Movie night'), from: 7 * 60 + 20, to: 9 * 60 + 50, location: t('Nebenraum', 'Side room') },
  { title: t('Siegerehrung', 'Award ceremony'), from: 22 * 60 + 20, to: 23 * 60, location: t('Halle', 'Hall') },
  { title: t('Abbau', 'Teardown'), from: 46 * 60, to: 49 * 60, location: t('Halle', 'Hall') },
];

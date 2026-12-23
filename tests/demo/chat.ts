// The chats of the demo party: a few hundred messages in three rooms, spread from yesterday to now, and direct chats
// of the participant, some of them with unread messages.
import { randomUUID } from 'node:crypto';
import { sendMessage } from '../../src/server/chat/messages';
import { toggleReaction } from '../../src/server/chat/reactions';
import { createRoom, setRoomGrant } from '../../src/server/chat/rooms';
import { getDatabasePool } from '../../src/server/database';
import { markChatReadUpTo } from '../../src/server/read-state';
import { saved, type DemoContext } from './context';
import { demoParticipant, demoPeople } from './party';

type Line = [sender: string, de: string, en: string];

// Chatter for the earlier hours; a few lines in a row from one person show the compact follow-up rows.
const chatter: Line[][] = [
  [['Pixel', 'Moin zusammen.', 'Morning all.']],
  [['Byte', 'Der Server ist wieder online.', 'The server is back online.'], ['Byte', 'Neustart hat gereicht.', 'A restart was enough.']],
  [['Nova', 'Wer mag Kaffee?', 'Who wants coffee?']],
  [['Hex', 'Ich! Schwarz bitte.', 'Me! Black, please.']],
  [['Lumi', 'Hat jemand einen HDMI-Adapter dabei?', 'Did anyone bring an HDMI adapter?']],
  [['Domi', 'In meiner Tasche, komm vorbei.', 'In my bag, come over.'], ['Domi', 'Platz C5.', 'Seat C5.']],
  [['Kalle', 'Die Steckdosen in Reihe D sind geprüft.', 'The power strips in row D are checked.']],
  [['Sushi', 'Lust auf eine Runde Trackmania?', 'Up for a round of Trackmania?']],
  [['Fizz', 'Gleich, ich lade noch die Strecke.', 'In a minute, still loading the track.']],
  [['Momo', 'Die Musik in der Küche ist super.', 'The music in the kitchen is great.']],
  [['Wombat', 'Ich habe meinen Controller vergessen.', 'I forgot my controller.'], ['Wombat', 'Kann mir jemand einen leihen?', 'Can someone lend me one?']],
  [['Mimi', 'Am Infotisch liegen zwei.', 'There are two at the info desk.']],
  [['Turbo', 'Mein Ping ist heute traumhaft.', 'My ping is a dream today.']],
  [['Kiwi', 'Wann gibt es Abendessen?', 'When is dinner?']],
  [['Bea', 'Grillen ab etwa 18 Uhr.', 'Barbecue from about 6 PM.']],
  [['Glitch', 'Kurze Frage: wo ist der Müllbeutel-Vorrat?', 'Quick one: where are the spare bin bags?']],
  [['Sven', 'Unter der Theke.', 'Under the counter.']],
  [['Lotte', 'Wer spielt nachher Mario Kart?', 'Who is playing Mario Kart later?']],
  [['Olli', 'Ich, aber nur zum Spaß.', 'Me, but just for fun.']],
  [['Pepper', 'Die Projektion sieht klasse aus.', 'The projection looks great.']],
];

const tournamentChatter: Line[] = [
  ['Tobi', 'Anmeldungen laufen, schaut in die Turnierliste.', 'Registrations are open, check the tournament list.'],
  ['Rocket', 'Unser Team ist noch nicht voll.', 'Our team is not full yet.'],
  ['Jonsi', 'Ich kann aushelfen.', 'I can help out.'],
  ['Ping', 'Wann startet Age of Empires?', 'When does Age of Empires start?'],
  ['Tobi', 'Nach der Gruppenphase geht es weiter.', 'It continues after the group stage.'],
  ['Zappel', 'Ergebnis ist eingetragen.', 'The result is in.'],
];

const foodChatter: Line[] = [
  ['Mimi', 'Kuchen steht in der Küche.', 'There is cake in the kitchen.'],
  ['Uwe', 'Gibt es noch Club Mate?', 'Is there any Club Mate left?'],
  ['Nova', 'Zwei Kisten im Kühlschrank.', 'Two crates in the fridge.'],
  ['Fussel', 'Wer geht zum Bäcker?', 'Who is going to the bakery?'],
  ['Kalle', 'Ich, gegen neun.', 'I am, around nine.'],
];

export async function seedChats(context: DemoContext): Promise<void> {
  const { t, admin, actor, ago } = context;
  const database = getDatabasePool();
  const { rows: [system] } = await database.query<{ id: string }>('SELECT id::text AS id FROM chat_rooms WHERE is_system');
  const room = async (name: string) => {
    const { id } = saved(await createRoom(admin, name));
    saved(await setRoomGrant(admin, id, context.participantGroupId, 'write'));
    return id;
  };
  const tournaments = await room(t('Turniere', 'Tournaments'));
  const food = await room(t('Essen & Trinken', 'Food & drinks'));

  // The nicknames a text may mention, to hand the server the accounts with the message.
  const nicknames = new Map(demoPeople.map(([nickname]) => [nickname, actor(nickname).id]));
  const mentioned = (body: string) => [...body.matchAll(/@(\p{L}+)/gu)].flatMap(([, name]) => nicknames.get(name!) ?? []);

  const send = async (target: Parameters<typeof sendMessage>[1], sender: string, body: string, minutesAgo: number) => {
    const sent = saved(await sendMessage(actor(sender), target, randomUUID(), body, mentioned(body)));
    // The app always writes "now"; a party that has been running needs older messages.
    await database.query('UPDATE chat_messages SET created_at = $2 WHERE id = $1', [sent.message.id, ago(minutesAgo)]);
    return sent.message.id;
  };
  const inRoom = (roomId: string, sender: string, body: string, minutesAgo: number) =>
    send({ kind: 'room', id: roomId }, sender, body, minutesAgo);

  // Three rounds of chatter from yesterday up to two hours ago.
  const blocks = [chatter, chatter, chatter, chatter, chatter, chatter].flatMap((round) => round);
  const oldest = 23 * 60;
  const newest = 2 * 60;
  let count = 0;
  const reactable: string[] = [];
  for (const [index, block] of blocks.entries()) {
    const start = Math.round(oldest - (index * (oldest - newest)) / blocks.length);
    // Each pass goes out under other names, so that nobody writes more than the send limit allows.
    for (const [offset, [sender, de, en]] of block.entries()) {
      const author = demoPeople[(demoPeople.findIndex(([name]) => name === sender) + Math.floor(index / chatter.length)) % demoPeople.length]![0];
      const id = await inRoom(system!.id, author, t(de, en), start - offset);
      if (count++ % 11 === 3) reactable.push(id);
    }
  }
  await inRoom(system!.id, 'Admin', t('Bitte keine Getränke neben den Switch stellen.', 'Please keep drinks away from the switch.'), 6 * 60);
  await inRoom(system!.id, 'Admin', t('Um 17 Uhr kurzes Orga-Treffen an der Theke.', 'Short organiser meeting at the counter at 5 PM.'), 100);

  // The last lines are the ones that show when the room opens.
  const recent: [sender: string, body: string, minutesAgo: number][] = [
    ['Pixel', t('Moin zusammen, der Switch in Reihe B läuft wieder.', 'Morning all, the switch in row B is back up.'), 95],
    ['Nova', t('Top, danke dir!', 'Great, thank you!'), 93],
    ['Kabelsalat', t('Hat jemand ein LAN-Kabel übrig? Meins hat nur noch Wackelkontakt.', 'Does anyone have a spare LAN cable? Mine keeps dropping out.'), 52],
    ['Pixel', t('Am Infotisch liegen noch drei.', 'There are three left at the info desk.'), 50],
    ['Kabelsalat', t('Gefunden 👍', 'Got one 👍'), 47],
    ['Rocket', t(`@${demoParticipant} hast du nach dem Essen Lust auf eine Runde Age of Empires?`,
      `@${demoParticipant} up for a round of Age of Empires after dinner?`), 31],
    ['Hex', t('Ich! Setz mich auf die Liste.', 'Me! Put me on the list.'), 29],
    [demoParticipant, t('Bin auch dabei, aber erst nach dem Halbfinale.', 'Count me in, but only after the semifinal.'), 22],
    ['Bea', t('Der Beamer zeigt jetzt das Turnier in groß.', 'The projector is showing the tournament now.'), 9],
    ['Byte', t('Erinnerung: Pizza nur noch bis 18 Uhr bestellen!', 'Reminder: pizza orders close at 6 PM!'), 3],
  ];
  const lines: string[] = [];
  for (const [sender, body, minutesAgo] of recent) lines.push(await inRoom(system!.id, sender, body, minutesAgo));

  const reactions: [string, string, string][] = [
    [lines[4]!, demoParticipant, '🎉'], [lines[4]!, 'Pixel', '🎉'],
    [lines[9]!, demoParticipant, '👍'], [lines[9]!, 'Nova', '👍'], [lines[9]!, 'Sushi', '👍'],
    [lines[8]!, 'Kabelsalat', '❤️'],
    ...reactable.flatMap((id, index): [string, string, string][] => [
      [id, 'Lumi', index % 2 ? '😂' : '👍'], ...(index % 3 ? [] : [[id, 'Domi', '🎉'] as [string, string, string]]),
    ]),
  ];
  for (const [messageId, nickname, emoji] of reactions) saved(await toggleReaction(actor(nickname), messageId, emoji));

  const tournamentLines: string[] = [];
  for (let round = 0; round < 4; round++) {
    for (const [index, [sender, de, en]] of tournamentChatter.entries()) {
      tournamentLines.push(await inRoom(tournaments, sender, t(de, en), 20 * 60 - round * 4 * 60 - index * 7));
    }
  }
  tournamentLines.push(await inRoom(tournaments, 'Tobi', t('Halbfinale Mario Kart läuft an Tisch 4.', 'Mario Kart semifinal is on at table 4.'), 14));
  tournamentLines.push(await inRoom(tournaments, 'Sushi', t('Uns fehlt noch eine Person für Rocket League.', 'We still need one player for Rocket League.'), 8));
  await inRoom(tournaments, 'Tobi', t(`@${demoParticipant} dein Gegner hat das Ergebnis gemeldet, bitte bestätigen.`,
    `@${demoParticipant} your opponent has reported the result, please confirm it.`), 4);

  const foodLines: string[] = [];
  for (let round = 0; round < 4; round++) {
    for (const [index, [sender, de, en]] of foodChatter.entries()) {
      foodLines.push(await inRoom(food, sender, t(de, en), 19 * 60 - round * 4 * 60 - index * 9));
    }
  }
  foodLines.push(await inRoom(food, 'Rocket', t('Kaffee ist frisch aufgesetzt.', 'Fresh coffee is ready.'), 40));

  // Direct chats: the last `unread` lines of each are new for the participant.
  const directs: { partner: string; unread: number; messages: [sender: string, body: string, minutesAgo: number][] }[] = [
    {
      partner: 'Tobi', unread: 1, messages: [
        ['Tobi', t('Bist du nachher beim Rocket-League-Turnier dabei?', 'Are you in for the Rocket League tournament later?'), 12],
        [demoParticipant, t('Klar, meld uns an!', 'Sure, sign us up!'), 11],
        ['Tobi', t('Mache ich. Wir brauchen noch einen Teamnamen.', 'Will do. We still need a team name.'), 6],
      ],
    },
    { partner: 'Pixel', unread: 1, messages: [['Pixel', t('Ich habe dir das Netzteil an den Platz gelegt.', 'I left the power supply at your seat.'), 2]] },
    {
      partner: 'Mimi', unread: 3, messages: [
        [demoParticipant, t('Kann ich beim Grillen helfen?', 'Can I help with the barbecue?'), 180],
        ['Mimi', t('Gern! Komm gegen halb sechs.', 'Gladly! Come at half past five.'), 75],
        ['Mimi', t('Bring Teller mit, wenn du welche findest.', 'Bring plates if you find any.'), 74],
        ['Mimi', t('Und frag Nova nach der Kohle.', 'And ask Nova about the charcoal.'), 73],
      ],
    },
    {
      partner: 'Nova', unread: 0, messages: [
        ['Nova', t('Dein Kuchen war sehr gut.', 'Your cake was really good.'), 20 * 60],
        [demoParticipant, t('Danke, das Rezept schicke ich dir.', 'Thanks, I will send you the recipe.'), 19 * 60],
      ],
    },
  ];
  const reader = actor(demoParticipant);
  for (const { partner, unread, messages } of directs) {
    const ids: string[] = [];
    for (const [sender, body, minutesAgo] of messages) {
      const other = sender === demoParticipant ? partner : demoParticipant;
      ids.push(await send({ kind: 'direct', accountId: actor(other).id }, sender, body, minutesAgo));
    }
    const lastRead = ids[ids.length - 1 - unread];
    if (lastRead) saved(await markChatReadUpTo(reader, lastRead));
  }

  // Rooms have been open for weeks, so what has just been written counts as new.
  await database.query('UPDATE chat_room_grants SET granted_at = $1', [ago(20 * 24 * 60)]);
  const readTo = [lines.at(-3)!, tournamentLines.at(-1)!, foodLines.at(-1)!];
  for (const id of readTo) saved(await markChatReadUpTo(reader, id));
}

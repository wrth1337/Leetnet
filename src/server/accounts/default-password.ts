import { randomInt } from 'node:crypto';

const passwordWords = [
  'abend', 'adler', 'ampel', 'apfel', 'arm', 'atem', 'auge', 'auto', 'bach', 'bad',
  'bahn', 'ball', 'bank', 'baum', 'becher', 'beere', 'berg', 'bild', 'birne', 'blatt',
  'blume', 'boot', 'brot', 'buch', 'burg', 'bus', 'busch', 'dach', 'dorf', 'dose',
  'ecke', 'ei', 'eis', 'eimer', 'ente', 'erde', 'eule', 'faden', 'farbe', 'feld',
  'feuer', 'fisch', 'flamme', 'flasche', 'fliege', 'flur', 'fluss', 'form', 'freund', 'frost',
  'fuchs', 'fuß', 'garten', 'gast', 'gabel', 'gans', 'glas', 'glocke', 'gras', 'griff',
  'gruppe', 'hafen', 'hahn', 'hals', 'hand', 'haus', 'haut', 'heft', 'herd', 'herz',
  'holz', 'hose', 'hund', 'huhn', 'hut', 'insel', 'jacke', 'jahr', 'kakao', 'kamm',
  'karte', 'katze', 'keller', 'kerze', 'kiste', 'klee', 'kleid', 'knie', 'knopf', 'kopf',
  'korn', 'kraft', 'kreis', 'kreuz', 'kuchen', 'kugel', 'kunst', 'kuss', 'laden', 'lampe',
  'land', 'laube', 'leder', 'leiter', 'licht', 'lied', 'luft', 'maus', 'meer', 'mehl',
  'messer', 'mitte', 'mond', 'morgen', 'motor', 'mund', 'musik', 'muschel', 'nadel', 'nagel',
  'nase', 'nest', 'netz', 'nudel', 'nuss', 'ofen', 'ohr', 'ort', 'paket', 'papier',
  'park', 'pferd', 'pilz', 'pinsel', 'pizza', 'platz', 'post', 'preis', 'punkt', 'radio',
  'rand', 'raum', 'regen', 'reise', 'reis', 'ring', 'rose', 'ruder', 'ruhe', 'salat',
  'salz', 'sand', 'satz', 'schaf', 'schale', 'schiff', 'schild', 'schlaf', 'schnee', 'schule',
  'schuh', 'seite', 'seil', 'senf', 'sessel', 'sonne', 'spiel', 'sport', 'stadt', 'stall',
  'stamm', 'stern', 'stift', 'stoff', 'stuhl', 'sturm', 'suppe', 'tag', 'tanne', 'tanz',
  'tasse', 'tasche', 'taube', 'tee', 'teil', 'teller', 'tier', 'tisch', 'toast', 'ton',
  'tor', 'torte', 'traum', 'treppe', 'trommel', 'turm', 'uhr', 'ufer', 'urlaub', 'vogel',
  'wagen', 'wald', 'wand', 'wasser', 'weide', 'wein', 'welle', 'welt', 'werk', 'wetter',
  'wiese', 'wind', 'winter', 'wolke', 'wort', 'wurst', 'zahn', 'zaun', 'zeit', 'zelt',
  'zug', 'zucker', 'zunge',
] as const;

type IntegerPicker = (minimum: number, maximumExclusive: number) => number;

function capitalize(word: string): string {
  return `${word[0]?.toUpperCase() ?? ''}${word.slice(1)}`;
}

function selectWord(pickInteger: IntegerPicker): string {
  const index = pickInteger(0, passwordWords.length);
  const word = passwordWords[index];
  if (word === undefined) throw new RangeError('Random word selection was outside the word list.');
  return word;
}

export function generateDefaultPassword(pickInteger: IntegerPicker = randomInt): string {
  const firstWord = selectWord(pickInteger);
  const secondWord = selectWord(pickInteger);
  const number = pickInteger(1000, 10_000);

  if (!Number.isInteger(number) || number < 1000 || number >= 10_000) {
    throw new RangeError('Random number selection must be a four-digit integer.');
  }

  return `${capitalize(firstWord)}${capitalize(secondWord)}${number}`;
}

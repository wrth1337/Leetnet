// The form fields and answers shared by the routes of the tournaments.
import { failure } from '@/app/route-http';
import {
  groupStageLimits, maximumRoundRobinEntries, minimumRoundRobinEntries,
} from '@/domain/tournament-groups';
import { maximumScore, minimumKnockoutEntries, roundKeyLabel } from '@/domain/tournament-knockout';
import { maximumAttemptLimit, maximumPoints } from '@/domain/tournament-leaderboard';
import { maximumDisputeReasonLength } from '@/domain/tournament-results';
import { maximumTeamNameLength, minimumTeamNameLength } from '@/domain/tournament-teams';
import {
  maximumGameModeLength, maximumTournamentLocationLength, maximumTournamentTitleLength, maximumRulesLength,
  substitutesRange, teamSizeRange, tournamentFormats, type TournamentInputProblem,
} from '@/domain/tournaments';
import type { TournamentRejection } from '@/server/tournaments';

export const tournamentFields = (form: FormData | null) => ({
  title: form?.get('title'),
  format: form?.get('format'),
  maxParticipants: form?.get('maxParticipants'),
  startsAt: form?.get('startsAt'),
  registrationClosesAt: form?.get('registrationClosesAt'),
  location: form?.get('location'),
  gameMode: form?.get('gameMode'),
  rules: form?.get('rules'),
  entryKind: form?.get('entryKind') ?? undefined,
  teamSize: form?.get('teamSize'),
  substitutes: form?.get('substitutes'),
  thirdPlace: form?.get('thirdPlace'),
  groupCount: form?.get('groupCount'),
  advancing: form?.get('advancing'),
  scoring: form?.get('scoring'),
  attemptLimit: form?.get('attemptLimit'),
});

const [knockout] = tournamentFormats;

const problems: Record<TournamentInputProblem, string> = {
  title: `Gib einen Titel mit höchstens ${maximumTournamentTitleLength} Zeichen ein.`,
  format: 'Wähle ein Turniersystem.',
  'entry-kind': 'Wähle, ob Einzelne oder Teams teilnehmen.',
  'team-size': `Ein Team hat ${teamSizeRange.minimum} bis ${teamSizeRange.maximum} Spieler.`,
  substitutes: `Es gibt ${substitutesRange.minimum} bis ${substitutesRange.maximum} Ersatzspieler.`,
  'group-count': 'Wähle 2, 4 oder 8 Gruppen.',
  advancing: 'Wähle, wie viele je Gruppe weiterkommen.',
  scoring: 'Wähle, ob nach Punkten oder Zeit gewertet wird.',
  'attempt-limit': `Je Teilnehmer sind es 1 bis ${maximumAttemptLimit} Versuche oder unbegrenzt viele.`,
  max: `Die Höchstzahl liegt zwischen ${knockout.minimum} und ${knockout.maximum} Teilnehmern.`,
  'max-round-robin': `Jeder gegen jeden geht mit ${minimumRoundRobinEntries} bis ${maximumRoundRobinEntries} Teilnehmern.`,
  'max-groups': 'Je Gruppe sind es 3 bis 8 Teilnehmer, insgesamt höchstens 64.',
  start: 'Gib an, wann das Turnier beginnt.',
  deadline: 'Der Anmeldeschluss ist keine gültige Uhrzeit.',
  'deadline-after-start': 'Der Anmeldeschluss darf nicht nach dem Beginn liegen.',
  location: `Der Ort darf höchstens ${maximumTournamentLocationLength} Zeichen haben.`,
  'game-mode': `Der Spielmodus darf höchstens ${maximumGameModeLength} Zeichen haben.`,
  rules: `Infos und Regeln dürfen höchstens ${maximumRulesLength.toLocaleString('de-DE')} Zeichen haben.`,
};

const messages: Record<Extract<TournamentRejection, string>, [number, string]> = {
  forbidden: [403, 'Du darfst keine Turniere leiten.'],
  'not-found': [404, 'Dieses Turnier gibt es nicht mehr.'],
  cancelled: [409, 'Das Turnier wurde abgesagt.'],
  closed: [409, 'Die Anmeldung ist geschlossen.'],
  full: [409, 'Das Turnier ist voll.'],
  already: [409, 'Dieses Konto ist schon angemeldet.'],
  'not-registered': [409, 'Dieses Konto ist nicht angemeldet.'],
  'unknown-account': [422, 'Wähle ein aktives Konto aus.'],
  'wrong-kind': [409, 'Das passt nicht zu diesem Turnier.'],
  'kind-locked': [409, 'Einzel oder Team und die Teamgröße stehen fest, sobald jemand dabei ist.'],
  'team-name': [422, `Ein Teamname hat ${minimumTeamNameLength} bis ${maximumTeamNameLength} Zeichen.`],
  'name-taken': [409, 'Diesen Teamnamen gibt es in diesem Turnier schon.'],
  'team-gone': [409, 'Dieses Team gibt es nicht mehr.'],
  'team-full': [409, 'Das Team ist voll.'],
  'invite-only': [403, 'Diesem Team kann man nur mit Einladung beitreten.'],
  'not-captain': [403, 'Das darf nur der Kapitän.'],
  'is-captain': [409, 'Der Kapitän gibt die Rolle zuerst ab.'],
  'not-member': [409, 'Dieses Konto ist nicht in diesem Team.'],
  'already-invited': [409, 'Dieses Konto ist schon eingeladen.'],
  'no-slot': [409, 'Im Team ist kein Platz für eine weitere Einladung.'],
  'invitation-gone': [409, 'Die Einladung gilt nicht mehr.'],
  started: [409, 'Das Turnier hat schon begonnen.'],
  finished: [409, 'Das Turnier ist beendet.'],
  'still-open': [409, 'Die Anmeldung ist noch offen.'],
  'too-few': [409, `Für ein K.-o.-Turnier braucht es mindestens ${minimumKnockoutEntries} Teilnehmer.`],
  'not-drawn': [409, 'Die Teilnehmer haben sich geändert. Lose neu aus.'],
  'seeding-changed': [409, 'Die Setzliste wurde inzwischen geändert. Hier ist der neue Stand.'],
  'settings-locked': [409, 'Turniersystem, Höchstzahl, Gruppen und Spiel um Platz 3 stehen ab dem Start fest.'],
  'too-few-round-robin': [409, `Jeder gegen jeden braucht mindestens ${minimumRoundRobinEntries} Teilnehmer.`],
  'groups-open': [409, 'Es fehlen noch Ergebnisse in den Gruppen.'],
  'knockout-started': [409, 'Die K.-o.-Phase läuft schon.'],
  'group-closed': [409, 'Die K.-o.-Phase läuft schon. Dieses Ausscheiden lässt sich nicht mehr zurücknehmen.'],
  'attempt-value': [422, `Gib Punkte von 0 bis ${maximumPoints.toLocaleString('de-DE')} bzw. eine Zeit wie 1:05,30 ein.`],
  'attempt-limit': [409, 'Alle Versuche sind verbraucht.'],
  'attempt-gone': [404, 'Diesen Versuch gibt es nicht mehr.'],
  'attempt-decided': [409, 'Über diesen Versuch ist inzwischen entschieden.'],
  'attempts-open': [409, 'Abschließen geht erst, wenn kein Versuch mehr offen ist.'],
  'not-closed': [409, 'Die Rangliste ist nicht abgeschlossen.'],
  'has-attempts': [409, 'Nach dem ersten Versuch ändert das nur noch die Turnierleitung.'],
  'start-locked': [422, 'Es gibt schon Versuche. Der Beginn lässt sich nicht mehr in die Zukunft legen.'],
  'not-running': [409, 'Das Turnier läuft noch nicht.'],
  'match-gone': [404, 'Dieses Spiel gibt es nicht.'],
  'match-waiting': [409, 'Die Gegner dieses Spiels stehen noch nicht fest.'],
  decided: [409, 'Dieses Spiel hat schon ein Ergebnis.'],
  score: [422, `Gib für beide eine ganze Zahl von 0 bis ${maximumScore} ein.`],
  draw: [422, 'Ein Unentschieden ist im K.-o. nicht möglich.'],
  'round-time': [422, 'Eine der Startzeiten ist keine gültige Uhrzeit.'],
  'dependents-changed': [409, 'Inzwischen sind weitere Spiele betroffen. Prüfe die neue Liste.'],
  'not-decided': [409, 'Dieses Spiel hat noch kein Ergebnis.'],
  walkover: [409, 'Dieses Spiel wurde kampflos entschieden. Nimm stattdessen das Ausscheiden zurück.'],
  withdrawn: [409, 'Schon ausgeschieden.'],
  'not-withdrawn': [409, 'Nicht ausgeschieden.'],
  'entry-gone': [404, 'Diesen Teilnehmer gibt es in diesem Turnier nicht.'],
  'not-your-match': [403, 'Ergebnisse dieses Spiels melden und bestätigen nur die beiden Spieler bzw. Kapitäne.'],
  'reported-by-other': [409, 'Die Gegenseite hat inzwischen gemeldet. Bestätige oder widersprich.'],
  'no-report': [409, 'Für dieses Spiel ist nichts gemeldet.'],
  'own-report': [403, 'Die eigene Meldung bestätigt die Gegenseite.'],
  'report-changed': [409, 'Die Meldung wurde inzwischen geändert. Hier ist der neue Stand.'],
  disputed: [409, 'Gegen diese Meldung gibt es schon einen Widerspruch.'],
  unchanged: [409, 'Dagegen gibt es einen Widerspruch. Ändere den Stand oder warte auf die Turnierleitung.'],
  reason: [422, `Die Begründung darf höchstens ${maximumDisputeReasonLength} Zeichen haben.`],
};

export function tournamentFailure(rejection: TournamentRejection) {
  if (typeof rejection === 'string') {
    const [status, message] = messages[rejection];
    // The start is a field of the form.
    return failure(status, message, rejection === 'start-locked' ? 'start' : rejection);
  }
  if ('groupsNeed' in rejection) {
    const { minimum } = groupStageLimits(rejection.groupsNeed);
    return failure(409, `Für ${rejection.groupsNeed} Gruppen braucht es mindestens ${minimum} Teilnehmer.`, 'too-few');
  }
  if ('roundOrder' in rejection) {
    const message = rejection.roundOrder === 'third_place'
      ? 'Das Spiel um Platz 3 beginnt nicht vor dem Halbfinale.'
      : `${roundKeyLabel(rejection.roundOrder)}: Eine Runde beginnt nicht vor der vorherigen und nicht vor dem Turnier.`;
    return failure(422, message, rejection.roundOrder);
  }
  if ('roundBeforeStart' in rejection) {
    const round = roundKeyLabel(rejection.roundBeforeStart);
    return failure(422, `${round}: Die Startzeit läge vor dem neuen Beginn. Ändere zuerst die Rundenzeiten.`, 'start');
  }
  if ('entries' in rejection) {
    return failure(422, `Die Höchstzahl darf nicht unter der Zahl der Angemeldeten (${rejection.entries}) liegen.`, 'max');
  }
  // All limits of the maximum belong to the same field.
  const field = rejection.problem.startsWith('max-') ? 'max' : rejection.problem;
  return failure(422, problems[rejection.problem], field);
}

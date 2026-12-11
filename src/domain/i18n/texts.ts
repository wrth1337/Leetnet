// Every text of the interface. German is the source: its shape is the type English has to fulfil, so a missing or
// extra key and a wrong parameter fail `npm run typecheck`.
import type { Language } from './languages';
import { admin as adminDe } from './texts/admin.de';
import { admin as adminEn } from './texts/admin.en';
import { adminContent as adminContentDe } from './texts/adminContent.de';
import { adminContent as adminContentEn } from './texts/adminContent.en';
import { account as accountDe } from './texts/account.de';
import { account as accountEn } from './texts/account.en';
import { chat as chatDe } from './texts/chat.de';
import { chat as chatEn } from './texts/chat.en';
import { common as commonDe } from './texts/common.de';
import { common as commonEn } from './texts/common.en';
import { files as filesDe } from './texts/files.de';
import { files as filesEn } from './texts/files.en';
import { features as featuresDe } from './texts/features.de';
import { features as featuresEn } from './texts/features.en';
import { content as contentDe } from './texts/content.de';
import { content as contentEn } from './texts/content.en';
import { gallery as galleryDe } from './texts/gallery.de';
import { gallery as galleryEn } from './texts/gallery.en';
import { home as homeDe } from './texts/home.de';
import { home as homeEn } from './texts/home.en';
import { language as languageDe } from './texts/language.de';
import { language as languageEn } from './texts/language.en';
import { login as loginDe } from './texts/login.de';
import { login as loginEn } from './texts/login.en';
import { navigation as navigationDe } from './texts/navigation.de';
import { navigation as navigationEn } from './texts/navigation.en';
import { notifications as notificationsDe } from './texts/notifications.de';
import { notifications as notificationsEn } from './texts/notifications.en';
import { schedule as scheduleDe } from './texts/schedule.de';
import { schedule as scheduleEn } from './texts/schedule.en';
import { status as statusDe } from './texts/status.de';
import { status as statusEn } from './texts/status.en';
import { tournamentsBracket as tournamentsBracketDe } from './texts/tournamentsBracket.de';
import { tournamentsBracket as tournamentsBracketEn } from './texts/tournamentsBracket.en';
import { tournamentsPlay as tournamentsPlayDe } from './texts/tournamentsPlay.de';
import { tournamentsPlay as tournamentsPlayEn } from './texts/tournamentsPlay.en';
import { tournamentsTeams as tournamentsTeamsDe } from './texts/tournamentsTeams.de';
import { tournamentsTeams as tournamentsTeamsEn } from './texts/tournamentsTeams.en';
import { tournamentsView as tournamentsViewDe } from './texts/tournamentsView.de';
import { tournamentsView as tournamentsViewEn } from './texts/tournamentsView.en';
import { tournamentsServer as tournamentsServerDe } from './texts/tournamentsServer.de';
import { tournamentsServer as tournamentsServerEn } from './texts/tournamentsServer.en';
import { tournaments as tournamentsDe } from './texts/tournaments.de';
import { tournaments as tournamentsEn } from './texts/tournaments.en';
import { time as timeDe } from './texts/time.de';
import { time as timeEn } from './texts/time.en';

const de = {
  account: accountDe, admin: adminDe, adminContent: adminContentDe, chat: chatDe, common: commonDe, content: contentDe, features: featuresDe, files: filesDe, gallery: galleryDe, home: homeDe, language: languageDe, login: loginDe,
  navigation: navigationDe, notifications: notificationsDe, schedule: scheduleDe, status: statusDe, time: timeDe, tournaments: tournamentsDe, tournamentsBracket: tournamentsBracketDe, tournamentsPlay: tournamentsPlayDe, tournamentsServer: tournamentsServerDe, tournamentsTeams: tournamentsTeamsDe, tournamentsView: tournamentsViewDe,
};

export type Texts = typeof de;

const en: Texts = {
  account: accountEn, admin: adminEn, adminContent: adminContentEn, chat: chatEn, common: commonEn, content: contentEn, features: featuresEn, files: filesEn, gallery: galleryEn, home: homeEn, language: languageEn, login: loginEn,
  navigation: navigationEn, notifications: notificationsEn, schedule: scheduleEn, status: statusEn, time: timeEn, tournaments: tournamentsEn, tournamentsBracket: tournamentsBracketEn, tournamentsPlay: tournamentsPlayEn, tournamentsServer: tournamentsServerEn, tournamentsTeams: tournamentsTeamsEn, tournamentsView: tournamentsViewEn,
};

export const textsFor = (language: Language): Texts => (language === 'en' ? en : de);

// Each language by its own name, for the controls that switch between them.
export const languageNames: Record<Language, string> = { de: 'Deutsch', en: 'English' };

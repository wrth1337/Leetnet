// Every German text of the interface. German is the source: its shape is the type English has to fulfil, so a missing or
// extra key and a wrong parameter fail `npm run typecheck`.
import { admin as adminDe } from './texts/admin.de';
import { adminContent as adminContentDe } from './texts/adminContent.de';
import { account as accountDe } from './texts/account.de';
import { chat as chatDe } from './texts/chat.de';
import { common as commonDe } from './texts/common.de';
import { files as filesDe } from './texts/files.de';
import { features as featuresDe } from './texts/features.de';
import { content as contentDe } from './texts/content.de';
import { gallery as galleryDe } from './texts/gallery.de';
import { home as homeDe } from './texts/home.de';
import { https as httpsDe } from './texts/https.de';
import { language as languageDe } from './texts/language.de';
import { login as loginDe } from './texts/login.de';
import { navigation as navigationDe } from './texts/navigation.de';
import { notifications as notificationsDe } from './texts/notifications.de';
import { schedule as scheduleDe } from './texts/schedule.de';
import { screen as screenDe } from './texts/screen.de';
import { status as statusDe } from './texts/status.de';
import { tournamentsBracket as tournamentsBracketDe } from './texts/tournamentsBracket.de';
import { tournamentsPlay as tournamentsPlayDe } from './texts/tournamentsPlay.de';
import { tournamentsTeams as tournamentsTeamsDe } from './texts/tournamentsTeams.de';
import { tournamentsView as tournamentsViewDe } from './texts/tournamentsView.de';
import { tournamentsServer as tournamentsServerDe } from './texts/tournamentsServer.de';
import { tournaments as tournamentsDe } from './texts/tournaments.de';
import { time as timeDe } from './texts/time.de';

export const de = {
  account: accountDe, admin: adminDe, adminContent: adminContentDe, chat: chatDe, common: commonDe,
  content: contentDe, features: featuresDe, files: filesDe, gallery: galleryDe, home: homeDe, https: httpsDe,
  language: languageDe, login: loginDe, navigation: navigationDe, notifications: notificationsDe, schedule: scheduleDe,
  screen: screenDe, status: statusDe, time: timeDe, tournaments: tournamentsDe, tournamentsBracket: tournamentsBracketDe, tournamentsPlay: tournamentsPlayDe,
  tournamentsServer: tournamentsServerDe, tournamentsTeams: tournamentsTeamsDe, tournamentsView: tournamentsViewDe,
};

export type Texts = typeof de;

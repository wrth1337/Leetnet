# Leetnet

**The local web portal for your LAN party: chat, file sharing, announcements, schedule and tournaments, running on one server in your own network, without internet.**

![Leetnet home page of the demo party “ColdOak LAN” with announcements on the left and the guest's next match, the schedule and running tournaments on the right](docs/screenshots/en/home.webp)

## What is Leetnet?

Leetnet is the one address every guest opens when they sit down at your LAN party. It brings together what usually ends up spread over a group chat, a USB stick going round, a whiteboard and a paper bracket. The organisers install it on a single Linux machine with Docker, and guests only need a browser. Everything, including fonts and icons, is served from that machine, so it keeps working when the internet connection goes down.

The interface is available in English and German. Every guest picks their own language and one of four looks (skins), on a PC as well as on a phone.

## Features

### Chat

![Chat with the room list on the left and the room “General” with a “New messages” marker on the right](docs/screenshots/en/chat.webp)

Rooms for everyone or for a few groups, plus direct messages between guests. Messages arrive live, unread counts show where something happened, and the history is still there after a reload or a lost connection. Type `@` to mention someone in a room, react to messages with an emoji and see who is online. A link to a file from the file storage shows up as a card with name and size.

### File storage

![File storage with the categories “Patches & Maps”, “Games” and “Photos” and an upload in progress at the bottom](docs/screenshots/en/files.webp)

Share patches, maps and photos at LAN speed instead of passing around USB sticks. Files are sorted into categories with their own permissions, and large uploads that break off can be resumed where they stopped.

### Announcements and notifications

![Open notification panel under the bell with new messages, a tournament result to confirm and announcements](docs/screenshots/en/notifications.webp)

Organisers post announcements on the home page, for everyone or for selected groups, and guests can comment on them. An announcement can carry an anonymous poll, for example about the pizza order. The bell collects new messages, mentions, announcements and tournament events. New ones also pop up as a toast, with an optional sound and a counter in the browser tab.

### Schedule and tournaments

![Schedule of the party weekend with the tournament start times on top, time slots, places and a running item](docs/screenshots/en/schedule.webp)

![Knockout bracket of a Mario Kart 8 tournament with finished, reported and waiting matches and a “Confirm result” button](docs/screenshots/en/tournament.webp)

The schedule shows what happens when and where. Tournaments come in four formats (knockout, round robin, group stage with knockout, leaderboard) for single players or teams. Players report their own results and the opponent confirms them, so the bracket keeps itself up to date.

### Projector view

![Projector view with the running items of the schedule, the next one and a bar with the number of guests online, messages and participants](docs/screenshots/en/projector.webp)

A full screen view for a projector or a big TV. It turns through the schedule, announcements, open polls, running tournaments, latest results, some numbers about the party and pages you choose, such as the Wi-Fi details. It shows only what everyone may see.

### Pages

Pages hold everything that would otherwise be pinned to the wall: house rules, directions, network settings, the menu. Organisers write them in a simple text format with headings, lists and links, nest them one level deep and put them into the sidebar. A page can be limited to certain groups, so the network crew keeps its notes to itself.

### Administration: participants, groups, permissions and feature switches

![Permission overview with one row per group and switches for pages, announcements, schedule and tournaments](docs/screenshots/en/admin-permissions.webp)

Admins create participants one by one or import a whole list, note their seats, reset forgotten passwords and deactivate accounts after the party. Groups decide who may publish pages and announcements, maintain the schedule, run tournaments, and use which chat rooms and file categories. The permissions of all groups of an account add up. Features your party does not need, such as tournaments, can be switched off completely, and their data is kept until you switch them on again.

![Participant list with nicknames, seats and group chips, and the detail panel of one participant with actions such as “Edit seat” and “Reset password”](docs/screenshots/en/admin-participants.webp)

### Your account, on any screen

Under “My account” every guest changes their nickname, password and seat and chooses language and skin. Below 800 pixels the sidebar folds into a menu button, so Leetnet works on a phone as well.

| ![“My account” with profile, seat, appearance with language and skin, security and session](docs/screenshots/en/account.webp) | ![Home page on a phone with the menu button in the top bar](docs/screenshots/en/home-mobile.webp) |
| --- | --- |

## Skins

Every guest chooses a skin under “My account”. All four have the same layout and controls.

| Catppuccin Mocha (default) | CS 1.6 |
| --- | --- |
| ![Home page in the default skin Catppuccin Mocha: dark, soft and flat](docs/screenshots/en/home.webp) | ![Home page in the skin CS 1.6: olive surfaces, square 3D edges and a yellow accent](docs/screenshots/en/home-cs16.webp) |
| **MMO** | **RTS** |
| ![Home page in the skin MMO: dark stone, golden frames and serif headings](docs/screenshots/en/home-mmo.webp) | ![Home page in the skin RTS: cool slate with iron edges, rivets and a blue main button](docs/screenshots/en/home-rts.webp) |

## Quick start

You need a Linux server on amd64 with Docker Engine and the Compose plugin. Download `leetnet-<version>.tar.gz` and its `.sha256` file from the [releases page](https://github.com/wrth1337/leetnet/releases) (or the `-offline-amd64` archive for a server without internet), then run:

```sh
sha256sum --check leetnet-<version>.tar.gz.sha256
```

```sh
tar -xzf leetnet-<version>.tar.gz
```

```sh
cd leetnet
```

```sh
./leetnet install
```

The installer asks for the admin password, the name of your party, the port and the folder for uploaded files, starts Leetnet and prints the address your guests open, such as `http://192.168.1.10:3000`. Sign in with the nickname `Admin`. The [installation guide](docs/installation.md) explains every question and the unattended installation.

## Requirements and network

- **Server:** Linux on amd64 (x86_64) with Docker Engine and Compose 2 or newer. Raspberry Pi, Windows and macOS are not supported.
- **Hardware (provisional guide until the first real LAN test):** two CPU cores, 2 GB of RAM and 2 GB of free disk space for Docker, plus room for uploads and backups. In load tests with 60 simulated guests the Leetnet process stayed under 600 MB of memory (the database comes on top).
- **Ports:** guests reach Leetnet on one TCP port, `3000` by default (chosen during installation). Open it in the server's firewall. Nothing else needs to be reachable.
- **HTTPS (optional):** the installer can switch it on, later `leetnet https on`. The certificate is created on your server, without internet. Guests confirm the browser warning once, or install the root certificate from the help page ([HTTPS guide](docs/installation.md#https)). Without it, Leetnet speaks plain HTTP. A reverse proxy of your own works too ([proxy notes](docs/operations.md#reverse-proxy)).
- **Guests:** a current browser on a PC, laptop or phone. They need no installation and no internet.
- **Passwords:** a party network is shared with people you may not know. Tell your guests not to reuse an important password for their Leetnet account.

## Update, backup and restore

```sh
leetnet backup
```

writes the database and all uploaded files into one archive under `backups/`. `leetnet restore <archive>` brings that state back and keeps a copy of the current one first. `leetnet update` installs the latest release (or an offline archive you pass to it) and makes a backup before it starts. If you did not let the installer create the `leetnet` command, run `./leetnet` inside the installation folder instead. Details: [installation guide](docs/installation.md#back-up).

## Documentation

| Document | For | Content |
| --- | --- | --- |
| [Installation](docs/installation.md) | Organisers | Install, daily use, backup, restore, update, troubleshooting |
| [Operations](docs/operations.md) | Organisers, developers | Configuration, NAS storage, reverse proxy, running from source |
| [Features](docs/features.md) | Everyone | How each area of the interface behaves |
| [Architecture](docs/architecture.md) | Developers | Processes, Socket.IO, file transfer, data model, login |
| [Languages](docs/i18n.md) | Developers, translators | Text modules and glossary |
| [Development](docs/development.md) | Developers | Local setup, tests, harness, releases |

The documentation is written in English.

## Development

Leetnet is a Next.js app in TypeScript with a custom Node server for Socket.IO, PostgreSQL as its database and Flyway for migrations, all started with Docker Compose. For a local setup, the test suites and the conventions of the repository, see [development](docs/development.md) and [AGENTS.md](AGENTS.md).

## License and acknowledgements

Leetnet is released under the [MIT License](LICENSE).

It builds on the work of others:

- the [Catppuccin](https://catppuccin.com/palette/) Mocha palette for the default skin (MIT License),
- icons from [Lucide](https://lucide.dev) ([ISC License](public/third-party/lucide-LICENSE.txt)),
- the fonts Inter, Marcellus, Cinzel and Pixelify Sans (SIL Open Font License 1.1) and ArialPixel from [cs16.css](https://github.com/ekmas/cs16.css). Sources and licenses are listed in [public/fonts](public/fonts/README.md).

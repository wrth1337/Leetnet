# Installing Leetnet

This guide is for the organiser of a LAN party who runs Leetnet on their own server. You need a terminal, but no development knowledge.

All commands print their messages in German or English. Leetnet picks the language of your system. You can force one with `--lang de` or `--lang en`, or by setting `LEETNET_LANG`.

## What you need

- A computer running **Linux on amd64 (x86_64)**. Other systems and processors (including Raspberry Pi, Windows and macOS) are not supported.
- **Docker Engine** with the **Compose plugin** (`docker compose`, version 2 or newer). Follow [Docker's installation instructions](https://docs.docker.com/engine/install/).
- Permission to use Docker: either run the commands as `root`, or add your user to the `docker` group with `sudo usermod -aG docker "$USER"` and log in again.
- At least 2 GiB of free disk space for Docker, plus room for the files your guests upload and for backups.

## Get the release

Every release on the [releases page](https://github.com/wrth1337/leetnet/releases) has two archives, each with a `.sha256` checksum file:

| Archive | Use it when |
| --- | --- |
| `leetnet-<version>.tar.gz` | The server has internet access during installation. |
| `leetnet-<version>-offline-amd64.tar.gz` | The server has no internet. It contains everything, so bring it on a USB stick. |

Download the archive and its checksum file into the same folder, check it and unpack it in the place where Leetnet should live:

```sh
sha256sum --check leetnet-<version>.tar.gz.sha256
```

```sh
tar -xzf leetnet-<version>.tar.gz
```

This creates the folder `leetnet/`. That folder *is* your installation: your settings (`.env`) and backups (`backups/`) live in it. Keep it.

## Install

```sh
cd leetnet
```

```sh
./leetnet install
```

The command checks your system and then asks for:

1. **Admin password** (8 to 128 characters, entered twice). You sign in with the nickname `Admin`.
2. **Name of the LAN party** (default: `Leetnet`). You can change it later in the administration.
3. **Time zone** of the party (default: `Europe/Berlin`). All times are shown in it. You can change it later in the administration.
4. **Port** of the web app (default: `3000`).
5. **HTTPS?** (default: no). See [HTTPS](#https).
6. **Folder for uploaded files.** Leave it empty to use a Docker volume, or give an absolute path to a folder of its own, for example `/mnt/nas/leetnet-files` on a mounted NAS share. The folder must be empty: it belongs to Leetnet alone, and `restore` replaces everything in it. Leetnet creates the folder and hands it to the user with ID 1000. On a NAS share that does not allow this, set the permissions for user 1000 on the NAS.

The database password is generated for you. The settings go into `.env`, readable only by you. Passwords are never printed.

Finally Leetnet starts and prints the address, such as `http://192.168.1.10:3000`, that your guests open in their browser. If this computer has a firewall, allow this port, for example with `sudo ufw allow 3000/tcp`.

Running `install` again on an existing installation changes nothing.

### The `leetnet` command everywhere

At the end, `install` offers to create a link `/usr/local/bin/leetnet` so that `leetnet status` works in any folder (it may ask for your `sudo` password). If you say no, run `./leetnet` inside the installation folder. If a `/usr/local/bin/leetnet` from something else already exists, it stays untouched.

If you move the installation folder, the link points nowhere. Set it again:

```sh
sudo ln -sfn "$PWD/leetnet" /usr/local/bin/leetnet
```

## HTTPS

Without HTTPS, passwords and sessions cross the LAN readable for anyone who listens. With it, Leetnet encrypts them. No internet and no domain are needed: your server creates its own certificate for its host name and IP addresses.

```sh
leetnet https on
```

```sh
leetnet https off
```

The port stays the same, and addresses with `http://` lead on to `https://`. After switching on or off, everyone signs in once more.

**What your guests see.** The browser warns once on the first visit, because no official authority signed the certificate:

| Browser | Confirm with |
| --- | --- |
| Chrome, Edge | "Advanced", then "Proceed to …" |
| Firefox | "Advanced", then "Accept the Risk and Continue" |
| Safari | "Show Details", then "visit this website" |

Whoever wants no warning installs the root certificate. The page `https://<server>:3000/https` (linked below the sign-in form and in the user menu) offers the file and the steps for Windows, macOS, Android, iPhone, Linux and Firefox. This is voluntary. `leetnet status` shows the fingerprint of the root certificate, so that guests can compare it. The certificate only counts for local addresses and names and for this server.

**When the server moves to another network** (at home, then at the party), its address changes. Run `leetnet start` there: it creates a certificate for the new address. Installed root certificates stay valid, others confirm the warning again. Further names or addresses guests use, such as a DNS name of your router, go into `LEETNET_HTTPS_EXTRA_NAMES` in `.env` (separated by commas), then `leetnet start`.

Apps and scripts that call Leetnet over HTTP have to follow the redirect. The certificate lies in a Docker volume and is not part of backups: after a new installation, guests confirm it again.

## Daily use

| Command | What it does |
| --- | --- |
| `leetnet status` | Version, state of the services, address, free disk space, last backup |
| `leetnet logs` | The last messages of the services. `--follow` keeps reading |
| `leetnet rollback` | After a [failed update](#go-back-after-an-update), returns to the previous version and its data |
| `leetnet https on` / `off` | Switches [HTTPS](#https) on or off |
| `leetnet stop` | Stops Leetnet, for example after the party. All data stays |
| `leetnet start` | Starts it again |

After a restart of the server, Leetnet starts again on its own as soon as Docker runs (unless you stopped it with `leetnet stop`).

## Back up

```sh
leetnet backup
```

This pauses the web app for a moment and writes one archive with the database and all files to `backups/leetnet-<version>-<date>.tar`.

Leetnet also backs up **on its own** every 6 hours while it runs, without pausing, and keeps the newest 8 of these (`backups/leetnet-<version>-<date>-auto.tar`). Restore them like any other backup. Each one contains all files, so plan the disk space, or change the schedule with `LEETNET_BACKUP_INTERVAL` and `LEETNET_BACKUP_KEEP` in `.env` ([details](operations.md#automatic-backups)). They lie on the same computer as the installation, so they do not protect against a broken disk.

**Protect the backups.** They contain the password hashes of all accounts and every uploaded file. They do not contain `.env`. Copy important backups to another device.

## Restore

```sh
leetnet restore backups/leetnet-<version>-<date>.tar
```

This **replaces** the current state with that of the backup, including everything in the folder for uploaded files. It shows date and version of the backup and asks before it does anything. It first saves the current state as `...-before-restore.tar`. If the restore fails, that state is put back.

A backup from a newer version than the installed one is refused. Update first.

## Update

Updates make a backup first (`...-before-update.tar`).

With internet access:

```sh
leetnet update
```

Without internet, bring the offline archive of the new version and run:

```sh
leetnet update /path/to/leetnet-<version>-offline-amd64.tar.gz
```

Older versions are refused.

### Go back after an update

If the new version does not start, the web app stays stopped. Return to the version and the data from before the update with:

```sh
leetnet rollback
```

It shows both versions and the date of the backup, asks before it does anything, saves the current state as `...-before-rollback.tar` and then restores the previous version with the backup made by the update. It also works after an update that started, but **everything created since then disappears**.

Keep the Docker images of the previous version until you are sure about the new one, so do not run `docker image prune -a` right after an update. If an image is missing and there is no internet, load it from the offline archive of that version (`docker load -i images.tar`).

Only the last update can be undone. To go further back, unpack the archive of the old version, copy its `leetnet`, `compose.yaml` and `VERSION` into your installation folder, and run `./leetnet restore` with a backup made by that version.

## Unattended installation

Every command also runs without questions. Values come from environment variables, confirmations from `--yes`.

| Variable | Meaning |
| --- | --- |
| `LEETNET_ADMIN_PASSWORD` | Admin password (required without a terminal) |
| `LEETNET_PARTY_NAME` | Name of the LAN party |
| `LEETNET_TIME_ZONE` | Time zone of the party, such as `Europe/Vienna` (default `Europe/Berlin`), later under Admin → Settings |
| `LEETNET_WEB_PORT` | Port of the web app |
| `LEETNET_FILES_SOURCE` | Absolute path of the folder for uploaded files |
| `LEETNET_HTTPS` | `on` or `off` (default) |
| `LEETNET_HTTPS_EXTRA_NAMES` | Further names or IP addresses for the certificate, separated by spaces or commas |
| `LEETNET_LANG` | `de` or `en` |

`--link` or `--no-link` decides about the `leetnet` command. With `--yes` the link is created.

```sh
read -rs LEETNET_ADMIN_PASSWORD && export LEETNET_ADMIN_PASSWORD
```

```sh
./leetnet install --yes --no-link
```

After the installation, the settings in `.env` count, and these variables no longer override them. You can change further settings there, such as upload limits (see [operations.md](operations.md#configuration)), then apply them with `leetnet start`.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| "No access to Docker" | Is Docker running? Add your user to the group `docker` and log in again, or use `sudo`. |
| "Port … is already in use" | Choose another port. |
| "There is already data of a Leetnet installation" | Run the command in the folder of that installation. |
| With HTTPS, the warning names a wrong address, or comes back | The server has a new address: `leetnet start`. Or add the name guests use to `LEETNET_HTTPS_EXTRA_NAMES`. |
| Guests cannot open the page | Use the address with the server's LAN IP (not `localhost`) and check the firewall. |
| Leetnet does not start | `leetnet logs` shows why. `flyway` and `initialize` run once before the web app. |
| Signing in fails behind your own reverse proxy, or one address locks everyone out | Enter the proxy as `LEETNET_TRUSTED_PROXIES` in `.env` (see [reverse proxy](operations.md#reverse-proxy)), then `leetnet start`. |

## Remove Leetnet

This deletes all data. Back up first if you might want it again.

```sh
cd /path/to/leetnet && ./leetnet stop
```

```sh
docker compose down --volumes
```

```sh
sudo rm -f /usr/local/bin/leetnet
```

Then delete the installation folder and, if you used one, the folder for uploaded files.

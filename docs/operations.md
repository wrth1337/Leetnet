# Operations

Running from source, configuration, storage (including NAS), proxy, update, backup and restore. Organisers who install from a release read the [installation guide](installation.md). It covers installation, [update](installation.md#update), [backup](installation.md#back-up) and [restore](installation.md#restore).

- [Compose in the LAN](#compose-in-the-lan)
- [Start the production build](#start-the-production-build)
- [PostgreSQL and migrations](#postgresql-and-migrations)
- [File storage directory](#file-storage-directory)
- [Reverse proxy](#reverse-proxy)
- [HTTPS profile](#https-profile)
- [Health check and logs](#health-check-and-logs)
- [Backup and restore](#backup-and-restore)

## Compose in the LAN

Organisers install Leetnet from a release with the `leetnet` command ([guide](installation.md)). From source, the stack is built with `compose.yaml` and the addition `compose.build.yaml`:

```sh
export LEETNET_DB_PASSWORD='<your database password>'
export LEETNET_ADMIN_PASSWORD='<your initial admin password>'
docker compose -f compose.yaml -f compose.build.yaml pull db flyway
docker compose -f compose.yaml -f compose.build.yaml build web
docker compose -f compose.yaml -f compose.build.yaml up --pull never -d
```

`compose.yaml` is the stack of an installation: `db`, the migrations (`flyway`), the first-time setup (`initialize`), `web` and the [automatic backups](#automatic-backups) (`backup`). The last two use the same web image (`node build/initialize.mjs` and `node build/server.mjs`). `compose.build.yaml` builds the web image from source and mounts `db/migrations/` into the official Flyway image. Compose waits for PostgreSQL, the migrations and the first-time setup before the web app starts. If a step fails, the web app stays stopped, and `docker compose logs flyway initialize` shows the cause. `db` and `web` start again after the computer restarts (`restart: unless-stopped`).

The web app is reachable at `http://<server LAN IP>:3000`. `LEETNET_WEB_PORT` changes the host port, `LEETNET_WEB_BIND_ADDRESS` can restrict the binding to one host address. The regular Compose start does not publish the database port. The PostgreSQL volume and the file volume `files_data` are kept by `docker compose down`. Where the files are stored is described under [File storage directory](#file-storage-directory).

`compose.yaml` avoids `:?` inside a fallback such as `${NEW:-${OLD:?}}`: Compose 2.26 (Debian 13) then reports the value as missing although `NEW` is set.

## Start the production build

Set up the database with your own initial admin password ([PostgreSQL and migrations](#postgresql-and-migrations)) and then start the build. `LEETNET_FILES_DIR` names an existing, writable directory for file storage ([storage directory](#file-storage-directory)).

```sh
npm run build
LEETNET_FILES_DIR=/path/to/file/storage npm run start
```

The home page is reachable at `http://localhost:3000`.
`npm run build` creates the Next.js build under `.next/` and the bundled server entry `build/server.mjs`. `npm run start` starts this server. It needs `node_modules/`, `public/` and `next.config.mjs` next to it, which is also how it sits in the Docker image. `PORT` or `npm run start -- --port 3001` changes the port, `--hostname 127.0.0.1` restricts the local server to loopback.

## PostgreSQL and migrations

Docker and the Compose plugin must be installed. Before the first start, set a database password and your own initial admin password, for example in the shell or in an `.env` file that is not committed. The first admin gets the nickname `Admin` and belongs to the default groups “Participants” and “Admin”. The password is stored only as a salted scrypt hash. Later starts do not apply the initial password again. A password that has been changed in the meantime is kept. `LEETNET_DB_NAME` and `LEETNET_DB_USER` are optional and default to `lantern` (the former name of the application, so existing volumes keep working). The PostgreSQL image takes these values when it first creates the volume. Later changes to the environment variables do not change existing credentials.

```sh
export LEETNET_DB_PASSWORD='<your database password>'
export LEETNET_ADMIN_PASSWORD='<your initial admin password>'
docker compose -f compose.yaml -f compose.build.yaml build web
docker compose -f compose.yaml -f compose.build.yaml run --rm initialize
docker compose -f compose.yaml -f compose.build.yaml run --rm flyway validate
```

For a Next.js server on the same computer, also use `compose.local.yaml` during setup. PostgreSQL is then reachable on `127.0.0.1`. The default port is `5432`. If needed, pick a free port with `LEETNET_DB_PORT` and use the same value for Compose and when starting Next.js. Next.js reads the same values for database name, user and password as the first-time setup. `LEETNET_DB_HOST` overrides the default host `127.0.0.1`.

```sh
export LEETNET_DB_PORT=55432
docker compose -f compose.yaml -f compose.build.yaml -f compose.local.yaml run --rm initialize
```

`up -d` also starts the first-time setup after a successful migration. It runs in the web image (`leetnet-web:dev`), and its code is [`cli.ts`](../src/server/installation/cli.ts), which `scripts/dev.sh` also runs directly with Node. On the first setup it also takes over the LAN name from `LEETNET_PARTY_NAME` (1 to 120 characters) and the time zone from `LEETNET_TIME_ZONE` (an IANA name), otherwise the database defaults apply.

The web process reads the time zone at its start and after a change in the settings. A value changed by hand in the database applies after a restart or with the next page view.

To migrate and check the current schema:

```sh
docker compose -f compose.yaml -f compose.build.yaml run --rm flyway migrate
docker compose -f compose.yaml -f compose.build.yaml run --rm flyway validate
```

| Setting | Meaning |
| --- | --- |
| `LEETNET_DB_PASSWORD` | Required PostgreSQL password. With an existing volume it must match the stored password. |
| `LEETNET_ADMIN_PASSWORD`, `LEETNET_PARTY_NAME`, `LEETNET_TIME_ZONE` | Initial password, LAN name and time zone for the first setup. Later changes are kept. |
| `LEETNET_DB_NAME`, `LEETNET_DB_USER` | Database and user, each `lantern` if not set. |
| `LEETNET_WEB_PORT`, `LEETNET_WEB_BIND_ADDRESS` | Host port `3000` and binding `0.0.0.0` if not set. |
| `LEETNET_WEB_IMAGE`, `LEETNET_MIGRATE_IMAGE` | Image names. From source `leetnet-web:dev`, and `compose.build.yaml` replaces the Flyway image. Releases pin their images. |
| `LEETNET_MIGRATIONS_DIR` | Directory of the Flyway SQL files, `db/migrations/` by default. |
| `LEETNET_DB_HOST`, `LEETNET_DB_PORT` | Database host and port for the local Next.js process, `127.0.0.1:5432` by default. In Compose the web app uses `db:5432`. |
| `PORT` | Port of the local `npm run start`, `3000` by default. |

## File storage directory

`LEETNET_FILES_DIR` names the directory of file storage. Contents are stored under `content/<storage ID>`, incomplete uploads under `partial/<storage ID>` ([storage](../src/server/files/storage.ts)). Images of pages lie under `content/` too, so the file backup covers them. The storage ID is a random UUID. Display names appear in no path. Both subdirectories must be on the same file system, so that an upload is completed with an atomic rename. At startup the server creates them, writes a probe file and renames it. If the directory is missing, is not writable or the rename fails, the server does not start and reports `File storage is not usable (LEETNET_FILES_DIR): …`. It does not create the directory itself, so that a missing mount does not silently fill the disk underneath.

Compose mounts the volume `files_data` at `/var/lib/leetnet/files`. For a NAS or a separate disk, `LEETNET_FILES_SOURCE` sets a path on the server instead (bind mount):

```sh
export LEETNET_FILES_SOURCE=/mnt/nas/leetnet-files
```

The web image runs as the user `node` (UID and GID 1000). The path must belong to it or be writable for it:

```sh
sudo chown -R 1000:1000 /mnt/nas/leetnet-files
```

On network shares the mount decides the permissions: NFS for example with `all_squash,anonuid=1000,anongid=1000` in the export, CIFS/SMB with the mount options `uid=1000,gid=1000`. The share must be mounted before Compose starts.

### Configuration

Operating variables are named `LEETNET_*`. Installations from before the rename may keep setting `LANTERN_*`: the web app, the first-time setup ([`environment.ts`](../src/server/environment.ts)) and `compose.yaml` read the old variable as long as the new one is not set or empty. This does not apply to test and development variables. The Compose project name is fixed to `leetnet` (in `compose.yaml`), independent of the directory name. A stack that previously ran under another project name keeps its volumes only with `docker compose -p <old name>`.

| Setting | Meaning |
| --- | --- |
| `LEETNET_WEB_MEMORY_LIMIT` | Compose only: memory limit of the `web` service, `1g` by default. Under load the process stays below 600 MB according to the performance budget ([performance.md](performance.md)). If it exceeds the limit, Docker ends it, and `restart: unless-stopped` starts it again. |
| `LEETNET_TRUSTED_PROXIES` | Addresses or networks of [reverse proxies](#reverse-proxy), empty by default. |
| `LEETNET_HTTPS` | `on` with the [HTTPS profile](#https-profile), `off` by default. |
| `LEETNET_HTTPS_PORT`, `LEETNET_HTTPS_BIND_ADDRESS` | Compose only: port and address of the proxy, `3000` and `0.0.0.0` by default. |
| `LEETNET_HTTPS_NAMES` | Compose only: host names and IP addresses in the certificate, separated by commas. The `leetnet` command writes them. |
| `LEETNET_HTTPS_EXTRA_NAMES` | Read by the `leetnet` command: names added to those it finds. |
| `LEETNET_FILES_DIR` | Storage directory, required. Fixed to `/var/lib/leetnet/files` in Compose. |
| `LEETNET_FILES_SOURCE` | Compose only: volume name or path for the storage directory, `files_data` by default. |
| `LEETNET_FILES_RESERVE_MB` | Space that uploads must leave free, in MiB, `1024` by default. |
| `LEETNET_UPLOAD_CHUNK_MB` | Largest chunk size of an upload in MiB (1 to 256), `16` by default. |
| `LEETNET_UPLOAD_EXPIRY_HOURS` | Time in hours (1 to 8760) after which an upload without a new chunk is discarded and its partial storage freed, `24` by default. |
| `LEETNET_UPLOAD_UNSTARTED_MINUTES` | Time in minutes (1 to 525600) for uploads of which no chunk has arrived yet, `30` by default. |
| `LEETNET_UPLOAD_MAX_OPEN` | Highest number of open uploads per account (1 to 100), `3` by default. |
| `LEETNET_UPLOAD_ACCOUNT_SHARE_PERCENT` | Share of the free space in percent (1 to 100) that the open uploads of one account may reserve together once it has more than one, `25` by default. A single upload may use all available space. |
| `LEETNET_DOWNLOAD_STALL_SECONDS` | Time in seconds (1 to 3600) after which a large download without progress is ended and its slot freed, `60` by default. |
| `LEETNET_PREVIEW_MAX_MB` | Largest image file (PNG, JPEG, GIF, WebP) with a preview in the catalogue, in MiB (0 to 1024). `0` shows no preview, `10` by default. |
| `LEETNET_DEV_FILES_DIR` | Storage directory of `npm run dev`, `.leetnet-dev/files` by default. |

## Reverse proxy

A reverse proxy in front of Leetnet must pass through WebSockets and the `Host` header, set `X-Forwarded-For` and `X-Forwarded-Proto`, and be entered in `LEETNET_TRUSTED_PROXIES`.

`LEETNET_TRUSTED_PROXIES` lists IP addresses or networks, separated by commas or spaces, for example `172.18.0.1` or `10.0.0.5, fd00::/8`. Leetnet reads the two headers only from a TCP connection that comes from such an address. Then the sign-in lock and the logs count each participant on their own, and the origin check and the `Secure` flag of cookies follow the protocol of the proxy. From any other address the headers are ignored: the client address is that of the TCP connection and the protocol is `http`. An invalid entry stops the start of the server.

**Behind a TLS proxy the entry is required.** Without it, Leetnet takes the requests for `http` and refuses sign-ins, saves and the live connection as coming from a foreign origin.

- Enter only your proxies. Whoever connects from a listed address can claim any client address, so do not list the network of the participants.
- The address that counts is the one the `web` service sees. A proxy in a container of the same Compose network has its container address. A proxy on the Docker host that connects to the published port appears with the gateway of the Compose network: `docker network inspect leetnet_default --format '{{(index .IPAM.Config 0).Gateway}}'`. Then also set `LEETNET_WEB_BIND_ADDRESS=127.0.0.1`, so that participants reach Leetnet only through the proxy.
- The proxy has to append the client address to `X-Forwarded-For` (with nginx `proxy_add_x_forwarded_for`) and set `X-Forwarded-Proto` to the protocol the participant used (with nginx `$scheme`).

Leetnet limits the size of requests itself ([abuse protection](architecture.md#abuse-protection-and-security-headers)). A proxy only needs a request limit above the chunk size (with nginx for example `client_max_body_size 20m`) and no long timeout. It should not cache responses.

Leetnet sends a `Content-Security-Policy` with every response. The proxy must pass it through unchanged and must not insert scripts or styles into pages, because the browser would block them.

## HTTPS profile

The Compose profile `https` adds the service `proxy` ([`Dockerfile.proxy`](../Dockerfile.proxy): nginx with [`certificate.sh`](../proxy/certificate.sh) and [`nginx.conf`](../proxy/nginx.conf)) in front of `web`. Organisers use `leetnet https on` and `off` ([guide](installation.md#https)), which write these settings into `.env`:

```sh
COMPOSE_PROFILES=https
LEETNET_HTTPS=on
LEETNET_HTTPS_PORT=3000
LEETNET_HTTPS_NAMES=lanbox,lanbox.local,192.168.1.10
LEETNET_WEB_BIND_ADDRESS=127.0.0.1
LEETNET_WEB_PORT=0
```

`web` must not be reachable from the LAN then, hence the loopback address and a free port. With `LEETNET_HTTPS=on` it trusts the networks of its own container interfaces, so no entry in `LEETNET_TRUSTED_PROXIES` is needed. The proxy overwrites `X-Forwarded-For` with the address of the participant.

- One port serves HTTPS and HTTP. HTTP is answered with a `307` that is not cached. There is no `Strict-Transport-Security`, because browsers would keep demanding HTTPS after the profile is switched off.
- The volume `https_data` holds the root certificate (10 years) with its key and the server certificate (820 days). The proxy keeps both as long as they fit: a new server certificate only when a name is missing or fewer than 30 days remain, a new root only when the root ends or the new certificate does not pass its name constraints. A check happens at every start of the container.
- The root is constrained to private address ranges, the endings `local`, `lan`, `home.arpa`, `internal` and `localhost` and the names of the server. A stolen key cannot pose as a site on the internet.
- The proxy sets no limit on request sizes and writes neither uploads nor downloads to disk, because Leetnet limits them itself.

## Health check and logs

`web` has a health check: every 15 seconds it asks `GET /health`, which answers `200` if the process responds and reaches the database, and `503` without the database. The route needs no sign-in and returns nothing else. After three failed checks `docker compose ps` and `leetnet status` show the service as `unhealthy`. Docker does not restart it for that: look at the logs, then run `leetnet stop` and `leetnet start`.

Every service limits its log to three files of 10 MB (`json-file` with `max-size` and `max-file`), whatever the default log driver of the host is.

## Backup and restore

An installation from a release backs up, restores and updates itself with `leetnet backup`, `restore` and `update` ([guide](installation.md#back-up)). `update` keeps the previous `compose.yaml`, `VERSION` and script together with the name of its backup in `.rollback/`, and `leetnet rollback` returns to them ([guide](installation.md#go-back-after-an-update)). Until a new version has started once, a further update keeps the older of these points. The size of one upload is limited in the administration ([features](features.md#managing-file-storage-categories)), not by a variable. The following manual steps apply to a stack started from source (append `-f compose.yaml -f compose.build.yaml` to every command). Before an update, stop the web app so that no further changes arrive after the time of the backup. PostgreSQL stays reachable for `pg_dump`. The archive contains, among other things, password hashes and sessions and belongs in a protected place. It backs up one database, but no files, Compose configuration, images or global PostgreSQL roles. The command under [Back up files](#back-up-files) backs up the files, everything else has to be available separately. The following commands apply to the Compose installation set up above:

```sh
docker compose stop web
umask 077
backup_file="leetnet-$(date +%Y%m%d-%H%M%S).dump"
( set -o noclobber; docker compose exec -T db sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-acl' > "$backup_file" ) && test -s "$backup_file"
```

Continue only after a successful backup. To check or restore, first create a **new, empty** database, because `createdb` aborts if the name already exists. The running database is not overwritten by this. Validation needs the migration files that match the backup.

```sh
docker compose exec -T db sh -c 'exec createdb -U "$POSTGRES_USER" leetnet_restore_test'
docker compose exec -T db sh -c 'exec pg_restore --single-transaction --exit-on-error --no-owner --no-acl -U "$POSTGRES_USER" -d leetnet_restore_test' < "$backup_file"
docker compose run --no-deps --rm -e 'FLYWAY_URL=jdbc:postgresql://db:5432/leetnet_restore_test' flyway validate
docker compose exec -T db sh -c 'exec psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d leetnet_restore_test -c "SELECT a.nickname, g.name FROM accounts a JOIN group_memberships m ON m.account_id = a.id JOIN groups g ON g.id = m.group_id ORDER BY a.nickname, g.name"'
```

Once the restore has been checked and this database is to be used, set the same name in the Compose configuration and start the installation again. The original database volume and the original database are kept.

```sh
export LEETNET_DB_NAME=leetnet_restore_test
docker compose up --pull never --no-build -d
```

### Back up files

With the web app stopped, back up **the database first, then the storage directory**. That way every file of the backed-up database also has its content in the file backup.

```sh
docker compose run --no-deps --rm -T --entrypoint tar web -C /var/lib/leetnet/files -cf - . > "leetnet-files-$(date +%Y%m%d-%H%M%S).tar"
```

To restore, unpack the archive into an empty storage directory or volume before the web app starts:

```sh
docker compose run --no-deps --rm -T --entrypoint tar web -C /var/lib/leetnet/files -xf - < leetnet-files-<timestamp>.tar
```

With a bind mount, the directory can also be backed up with the tools of the NAS. If database and files are not from the same point in time, this applies: partial files without an upload session and contents without a file entry do not appear in the catalogue. The server frees partial files at the next start. Contents without a file entry stay and can be deleted by hand after a comparison. An entry without content answers a download with 404 (message in the server log). An upload session whose partial file is missing or shorter than recorded is discarded when it is resumed.

### Automatic backups

The service `backup` writes an archive of database and files while Leetnet keeps running. It uses the PostgreSQL image, so there is nothing to download. The archives lie in `backups/` next to `compose.yaml` as `leetnet-<version>-<date>-auto.tar`, in the same format as those of `leetnet backup`, so `leetnet restore` reads them. A stack started from source writes them into the checkout with version `0.0.0`.

| Variable in `.env` | Default | Meaning |
| --- | --- | --- |
| `LEETNET_BACKUP_INTERVAL` | `6h` | Time between two backups, as `90s`, `30m` or `6h`. `0` switches them off |
| `LEETNET_BACKUP_KEEP` | `8` | How many automatic backups are kept |

After a change run `leetnet start` (from source: `docker compose ... up -d`).

- The interval counts from the newest automatic backup, so a restart does not add one. The first follows the first start.
- Only the oldest `-auto` archives are removed. Backups made by hand and those before an update or restore stay.
- **Disk space:** every archive contains all files, so 8 backups of 50 GB of files need about 400 GB. A run is skipped, with a message in `docker compose logs backup`, if the free space would drop below `LEETNET_FILES_RESERVE_MB`. `leetnet status` shows the last backup.
- The database is dumped first, then the files are packed. A file deleted in between is missing in that archive, or the run fails and is repeated after at most 5 minutes. Unfinished uploads are left out.
- `leetnet restore` and `update` stop the service while they work.
- Every automatic backup, `leetnet backup` and `leetnet restore` add a line to the [log of administrative actions](architecture.md#log-of-administrative-actions). The backups before a restore or an update do not. An archive does not contain the line about itself, and a restore brings back the log of that time plus the line about the restore.

The service is its own container, not a timer in the web process: it needs no `pg_dump` in the web image and no write access of the web app to the backups, and it keeps running if the web app hangs.


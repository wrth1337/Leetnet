#!/usr/bin/env bash
# Builds the images of one version and both release archives (online and offline) into dist/.
# Usage: bash scripts/release.sh <major.minor.patch> [--push]
# LEETNET_IMAGE_PREFIX and LEETNET_DIST_DIR serve the tests.
set -euo pipefail

version=${1:-}
push=${2:-}
if ! [[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || [[ -n $push && $push != --push ]]; then
  echo 'Usage: bash scripts/release.sh <major.minor.patch> [--push]' >&2
  exit 2
fi
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
prefix=${LEETNET_IMAGE_PREFIX:-ghcr.io/wrth1337}
dist=${LEETNET_DIST_DIR:-$root/dist}
web="$prefix/leetnet-web:$version"
migrate="$prefix/leetnet-migrate:$version"
proxy="$prefix/leetnet-proxy:$version"
# `db` and `backup` name the same image.
database=$(sed -n 's/^ *image: *\(postgres:.*\)$/\1/p' "$root/compose.yaml" | sort -u)

docker build --platform linux/amd64 --build-arg "LEETNET_VERSION=$version" -t "$web" -f "$root/Dockerfile" "$root"
docker build --platform linux/amd64 -t "$migrate" -f "$root/Dockerfile.migrate" "$root"
docker build --platform linux/amd64 -t "$proxy" -f "$root/Dockerfile.proxy" "$root"
docker image inspect "$database" >/dev/null 2>&1 || docker pull --platform linux/amd64 "$database"

staging=$(mktemp -d)
trap 'rm -rf -- "$staging"' EXIT
folder="$staging/leetnet"
mkdir -p "$folder" "$dist"
chmod 755 "$folder"
# The release names its images; nothing in the environment can point it elsewhere.
sed -e "s|image: \${LEETNET_MIGRATE_IMAGE:-.*}\$|image: $migrate|" \
  -e "s|image: \${LEETNET_WEB_IMAGE:-.*}\$|image: $web|" \
  -e "s|image: \${LEETNET_PROXY_IMAGE:-.*}\$|image: $proxy|" \
  -e "s|LEETNET_BACKUP_VERSION: .*|LEETNET_BACKUP_VERSION: \"$version\"|" "$root/compose.yaml" > "$folder/compose.yaml"
if grep -q '_IMAGE' "$folder/compose.yaml"; then
  echo 'compose.yaml still refers to an image variable.' >&2
  exit 1
fi
chmod 644 "$folder/compose.yaml"
install -m 755 "$root/release/leetnet" "$folder/leetnet"
printf '%s\n' "$version" > "$folder/VERSION"
chmod 644 "$folder/VERSION"

online="leetnet-$version.tar.gz"
offline="leetnet-$version-offline-amd64.tar.gz"
tar -C "$staging" --owner=0 --group=0 -czf "$dist/$online" leetnet
docker save -o "$folder/images.tar" "$web" "$migrate" "$proxy" "$database"
chmod 644 "$folder/images.tar"
tar -C "$staging" --owner=0 --group=0 -czf "$dist/$offline" leetnet
for file in "$online" "$offline"; do
  (cd "$dist" && sha256sum "$file" > "$file.sha256")
done

if [[ $push == --push ]]; then
  docker push "$web"
  docker push "$migrate"
  docker push "$proxy"
fi
echo "Release $version is in $dist."

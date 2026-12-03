#!/usr/bin/env bash
set -euo pipefail

hostname=0.0.0.0
port=${PORT:-3000}
while (( $# )); do
  case "$1" in
    -p|--port)
      if (( $# < 2 )); then echo 'Für --port fehlt der Wert.' >&2; exit 2; fi
      port=$2
      shift 2
      ;;
    --port=*) port=${1#*=}; shift ;;
    -H|--hostname)
      if (( $# < 2 )); then echo 'Für --hostname fehlt der Wert.' >&2; exit 2; fi
      hostname=$2
      shift 2
      ;;
    --hostname=*) hostname=${1#*=}; shift ;;
    *) echo "Unbekannte Option: $1" >&2; exit 2 ;;
  esac
done
if [[ ! "$port" =~ ^[0-9]+$ ]] || (( 10#$port < 1 || 10#$port > 65535 )); then
  echo 'Der Port muss zwischen 1 und 65535 liegen.' >&2
  exit 2
fi
if [[ ! -f build/server.mjs || ! -f .next/BUILD_ID ]]; then
  echo 'Der Produktionsbuild fehlt. Führe zuerst npm run build aus.' >&2
  exit 1
fi

export NODE_ENV=production
exec node build/server.mjs --hostname "$hostname" --port "$port"

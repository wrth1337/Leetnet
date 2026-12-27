#!/bin/sh
# Creates the root certificate of this installation once and a server certificate for the names in
# LEETNET_HTTPS_NAMES. The nginx image runs it before the server starts. What exists is kept as long as
# possible, because every new certificate shows the participants the browser warning again.
set -eu

dir=${LEETNET_HTTPS_DIR:-/etc/leetnet/https}
root_certificate=$dir/public/root.crt
root_key=$dir/root.key
certificate=$dir/server.crt
key=$dir/server.key
# A certificate that ends within 30 days is replaced. Apple accepts server certificates of up to 825 days.
renew_seconds=2592000
server_days=820
root_days=3650

fail() {
  echo "certificate: $1" >&2
  exit 1
}

mkdir -p "$dir/public"
chmod 755 "$dir" "$dir/public"
umask 077
work=$(mktemp -d "$dir/.new.XXXXXX")
trap 'rm -rf "$work"' EXIT

# --- names ------------------------------------------------------------------

label='[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?'
kind_of() {
  if printf '%s\n' "$1" | grep -Eq '^([0-9]{1,3}\.){3}[0-9]{1,3}$'; then echo IP
  elif printf '%s\n' "$1" | grep -Eq '^[0-9a-f]*:[0-9a-f:]*$'; then echo IP
  elif printf '%s\n' "$1" | grep -Eq "^$label(\\.$label)*\$"; then echo DNS
  else return 1
  fi
}

set -f
names=$(printf '%s\n' localhost 127.0.0.1 ${LEETNET_HTTPS_NAMES:+$(printf '%s' "$LEETNET_HTTPS_NAMES" | tr ',' ' ')} |
  tr 'A-Z' 'a-z' | awk '!seen[$0]++')
for name in $names; do
  kind_of "$name" >/dev/null || fail "\"$name\" is neither a host name nor an IP address (LEETNET_HTTPS_NAMES)."
done

# --- checks -----------------------------------------------------------------

matching_key() {
  [ -f "$1" ] && [ -f "$2" ] &&
    [ "$(openssl x509 -noout -pubkey -in "$1" 2>/dev/null)" = "$(openssl pkey -pubout -in "$2" 2>/dev/null)" ]
}

lasts() { openssl x509 -noout -checkend "$renew_seconds" -in "$1" >/dev/null 2>&1; }

signed_by_root() { openssl verify -CAfile "$root_certificate" "$1" >/dev/null 2>&1; }

covers_names() {
  for name in $names; do
    if [ "$(kind_of "$name")" = IP ]; then option=-checkip; else option=-checkhost; fi
    openssl x509 -noout "$option" "$name" -in "$1" | grep -q 'does match' || return 1
  done
}

# --- creation ---------------------------------------------------------------

new_key() { openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$1" 2>/dev/null; }

# Name constraints: an installed root vouches for private addresses, local names and the names of this server
# only, so that a stolen key cannot pose as a site on the internet.
create_root() {
  host=$(for name in $names; do
    if [ "$(kind_of "$name")" = DNS ] && [ "$name" != localhost ]; then echo "$name"; break; fi
  done)
  {
    printf '[req]\ndistinguished_name = subject\nprompt = no\n'
    printf '[subject]\nO = Leetnet\nCN = %.60s\n' "Leetnet ${host:-server} $(date +%Y-%m-%d)"
    printf '[ca]\nbasicConstraints = critical,CA:TRUE,pathlen:0\nkeyUsage = critical,keyCertSign,cRLSign\n'
    printf 'subjectKeyIdentifier = hash\nnameConstraints = critical,@constraints\n[constraints]\n'
    index=0
    for suffix in localhost local lan home.arpa internal; do
      index=$((index + 1))
      printf 'permitted;DNS.%s = %s\n' "$index" "$suffix"
    done
    for range in 10.0.0.0/255.0.0.0 100.64.0.0/255.192.0.0 127.0.0.0/255.0.0.0 169.254.0.0/255.255.0.0 \
      172.16.0.0/255.240.0.0 192.168.0.0/255.255.0.0 \
      0:0:0:0:0:0:0:1/ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff fc00:0:0:0:0:0:0:0/fe00:0:0:0:0:0:0:0 \
      fe80:0:0:0:0:0:0:0/ffc0:0:0:0:0:0:0:0; do
      index=$((index + 1))
      printf 'permitted;IP.%s = %s\n' "$index" "$range"
    done
    for name in $names; do
      index=$((index + 1))
      case $(kind_of "$name")$name in
        DNS*) printf 'permitted;DNS.%s = %s\n' "$index" "$name" ;;
        IP*:*) printf 'permitted;IP.%s = %s/ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff\n' "$index" "$name" ;;
        *) printf 'permitted;IP.%s = %s/255.255.255.255\n' "$index" "$name" ;;
      esac
    done
  } > "$work/root.cnf"
  new_key "$work/root.key"
  openssl req -x509 -new -key "$work/root.key" -days "$root_days" -config "$work/root.cnf" -extensions ca \
    -out "$work/root.crt"
  chmod 644 "$work/root.crt"
  mv "$work/root.key" "$root_key"
  mv "$work/root.crt" "$root_certificate"
  echo "certificate: new root certificate."
}

# Into the work folder; `install_server` puts it in place.
create_server() {
  {
    printf 'basicConstraints = critical,CA:FALSE\nkeyUsage = critical,digitalSignature\n'
    printf 'extendedKeyUsage = serverAuth\nauthorityKeyIdentifier = keyid\nsubjectAltName = @names\n[names]\n'
    index=0
    for name in $names; do
      index=$((index + 1))
      printf '%s.%s = %s\n' "$(kind_of "$name")" "$index" "$name"
    done
  } > "$work/server.cnf"
  new_key "$work/server.key"
  openssl req -new -key "$work/server.key" -subj '/CN=Leetnet' -out "$work/server.csr"
  openssl x509 -req -in "$work/server.csr" -CA "$root_certificate" -CAkey "$root_key" -days "$server_days" \
    -set_serial "0x$(openssl rand -hex 16)" -extfile "$work/server.cnf" -out "$work/server.crt" 2>/dev/null
}

install_server() {
  mv "$work/server.key" "$key"
  mv "$work/server.crt" "$certificate"
  echo "certificate: new server certificate for $(echo $names)."
}

if ! { matching_key "$root_certificate" "$root_key" && lasts "$root_certificate"; }; then create_root; fi

if ! { matching_key "$certificate" "$key" && lasts "$certificate" && signed_by_root "$certificate" &&
  covers_names "$certificate"; }; then
  create_server
  # A name outside the constraints of the existing root needs a new root.
  if ! signed_by_root "$work/server.crt"; then
    create_root
    create_server
    signed_by_root "$work/server.crt" || fail 'The new certificate does not pass the check against its root.'
  fi
  install_server
fi

openssl x509 -noout -fingerprint -sha256 -in "$root_certificate"

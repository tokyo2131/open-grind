#!/bin/bash
# Private macOS development relay. No AWS, sudo, firewall edits or public listener.
set -euo pipefail
umask 077
[[ "$(uname -s)" == Darwin ]] || { echo "Run on your Mac, not the Linux runner."; exit 1; }
root="$HOME/Library/Application Support/Nightgilt Push"
mkdir -p "$root/bin" "$root/state" "$root/private"
chmod 700 "$root" "$root/bin" "$root/state" "$root/private"
topic=dev.estopia.free-grind.v7ZC5GS4A6N
team=7ZC5GS4A6N
version=v2.0.1
bin="$root/bin/fcm-relay"
if ! command -v go >/dev/null 2>&1; then
  echo "Go is required. Install the free Go toolchain from https://go.dev/dl/ or brew install go."
  exit 1
fi
echo "Building pinned upstream relay for this Mac ($(uname -m))."
GOTOOLCHAIN=go1.27.4 GOSUMDB=sum.golang.org GOPROXY=https://proxy.golang.org GONOSUMDB= GOPRIVATE= GOINSECURE= CGO_ENABLED=0 GOBIN="$root/bin" go install -trimpath "git.opengrind.org/open-grind/fcm-relay/v2@$version"
go version -m "$bin" | grep -F "git.opengrind.org/open-grind/fcm-relay/v2"
if [[ "${1:-}" == --prepare-only ]]; then
  echo "PASS: native executable prepared. No relay started."
  exit 0
fi
if /usr/sbin/lsof -nP -iTCP:18080 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port 18080 already occupied. Existing processes left untouched."
  exit 1
fi
key="$root/private/apns.p8"
meta="$root/private/key-id"
if [[ ! -f "$key" || ! -f "$meta" ]]; then
  printf 'Path to your authorised production APNs AuthKey_XXXXXXXXXX.p8 (local path only): '
  IFS= read -r source
  source="${source/#\~/$HOME}"
  [[ -f "$source" && ! -L "$source" && -r "$source" ]] || { echo "Key file unavailable."; exit 1; }
  name="$(basename "$source")"
  [[ "$name" =~ ^AuthKey_([A-Z0-9]{10})\.p8$ ]] || { echo "Use the original Apple AuthKey filename."; exit 1; }
  kid="${BASH_REMATCH[1]}"
  printf 'Confirm this is an APNs key authorised for production topic %s, team %s (type YES): ' "$topic" "$team"
  IFS= read -r confirm
  [[ "$confirm" == YES ]] || { echo "No key imported."; exit 1; }
  [[ ! -e "$key" && ! -e "$meta" ]] || { echo "Incomplete existing credential configuration. No files overwritten."; exit 1; }
  /usr/bin/install -m 600 "$source" "$key"
  printf '%s\n' "$kid" > "$meta"
fi
[[ ! -L "$key" && ! -L "$meta" && -O "$key" && -O "$meta" ]] || { echo "Unsafe credential ownership."; exit 1; }
[[ "$(stat -f %Lp "$key")" == 600 && "$(stat -f %Lp "$meta")" == 600 ]] || { echo "Credential files must be mode 600."; exit 1; }
kid="$(cat "$meta")"
[[ "$kid" =~ ^[A-Z0-9]{10}$ ]] || { echo "Invalid APNs Key ID."; exit 1; }
# macOS development only. Do not forward this listener to the public internet.
# No private key contents in arguments. Only the path is passed to the provider.
log="$root/private/relay.log"
touch "$log"
chmod 600 "$log"
"$bin" serve --listen 127.0.0.1:18080 --store "$root/state" --apns-key "$key" --apns-key-id "$kid" --apns-team "$team" --apns-topic "$topic" >> "$log" 2>&1 &
pid=$!
cleanup() { kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
ready=false
for ((n=0;n<30;n++)); do
  kill -0 "$pid" 2>/dev/null || { echo "Relay exited. Review the protected local log; never share raw credentials or tokens."; exit 1; }
  if curl --noproxy '*' -fsS --max-time 2 http://127.0.0.1:18080/v1/health > "$root/private/health.json" 2>/dev/null; then
    if /usr/bin/python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); sys.exit(0 if d.get("apnsEnvironment")=="production" else 1)' "$root/private/health.json"; then
      ready=true
      break
    fi
  fi
  sleep 1
done
[[ "$ready" == true ]] || { echo "Production APNs readiness not confirmed."; exit 1; }
curl --noproxy '*' -fsS --max-time 3 http://127.0.0.1:18080/v1/keys > "$root/private/public-pins.json"
echo "PASS: local relay reports production APNs configuration. APNs delivery has NOT been proven."
echo "Local endpoint: http://127.0.0.1:18080"
echo "Public pins saved locally. No external HTTPS route created."
echo "Keep this Terminal open. Ctrl-C stops only this relay; persistent keys/state are retained."
wait "$pid"

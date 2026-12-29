#!/bin/bash
# Proves the app's Transfer.swift (ndt7 speed test) on this Mac alone: a pretend
# ndt7 server on 127.0.0.1 and a command-line harness. Nothing leaves the Mac.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(uname) = Darwin ]] || { echo "Requires macOS with Xcode"; exit 1; }
ios=modules/port53/ios
lab=tests/native/speed
out="$(mktemp -d)"
log="$out/server.log"
trap 'kill "${server:-}" 2>/dev/null || true; rm -rf "$out"' EXIT
clang -c -O1 "$ios/p53net.c" -o "$out/p53net.o"
swiftc -O -D PORT53_SPEED_LAB -import-objc-header "$ios/p53net.h" \
  "$ios/Transfer.swift" "$ios/Sockets.swift" "$lab/main.swift" "$out/p53net.o" \
  -o "$out/harness"
node "$lab/server.mjs" > "$log" &
server=$!
disown "$server"
for _ in $(seq 50); do grep -q '^PORT ' "$log" 2>/dev/null && break; sleep 0.1; done
port=$(sed -n 's/^PORT //p' "$log")
[[ -n $port ]] || { echo "pretend server did not start"; exit 1; }
status=0
"$out/harness" "$port" || status=$?
echo "server:"
grep -v '^PORT ' "$log" | sed 's/^/  /'
exit $status

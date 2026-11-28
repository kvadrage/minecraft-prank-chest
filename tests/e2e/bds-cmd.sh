#!/usr/bin/env bash
# Send a console command to the test BDS container.
# (The image's own `send-command` looks for the server by its exe symlink, which points
#  at Rosetta/QEMU when the amd64 image is emulated on Apple Silicon — so match the cmdline.)
set -euo pipefail
CONTAINER="${BDS_CONTAINER:-prankchest-bds}"
docker exec -i "$CONTAINER" bash -c '
  for p in /proc/[0-9]*; do
    c=$(tr "\0" " " < "$p/cmdline" 2>/dev/null || true)
    case "$c" in
      ./bedrock_server-*|*/bedrock_server-*) echo "$1" > "$p/fd/0"; exit 0;;
    esac
  done
  echo "bedrock_server process not found" >&2; exit 2
' _ "$*"

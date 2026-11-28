#!/usr/bin/env bash
# Build dist/PrankChest-v<version>.mcaddon from src/behavior_pack + src/resource_pack.
# Double-click the result (or open it with Minecraft) to import the addon.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(python3 -c 'import json;print(".".join(map(str,json.load(open("src/behavior_pack/manifest.json"))["header"]["version"])))')
OUT="dist/PrankChest-v$VERSION.mcaddon"
mkdir -p dist
rm -f "$OUT"
TMP=$(mktemp -d)
cp -R src/behavior_pack "$TMP/PrankChest_BP"
cp -R src/resource_pack "$TMP/PrankChest_RP"
find "$TMP" -name '.DS_Store' -delete
chmod -R u=rwX,go=rX "$TMP" # readable by everyone (BDS on Linux often runs as another user)
(cd "$TMP" && zip -qr -X "$OLDPWD/$OUT" PrankChest_BP PrankChest_RP)
rm -rf "$TMP"
echo "$OUT"

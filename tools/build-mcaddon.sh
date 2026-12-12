#!/usr/bin/env bash
# Build dist/PrankChest-v<version>.mcaddon from src/behavior_pack + src/resource_pack.
# Double-click the result (or open it with Minecraft) to import the addon.
#
#   tools/build-mcaddon.sh           # refuses to build if the versions disagree, or if src/
#                                    # changed since the tag of this version was released
#   tools/build-mcaddon.sh --force   # build anyway (local experiments only — never ship that)
#
# Minecraft replaces an imported pack only when the new version is HIGHER: a changed build that
# keeps the old version number is silently ignored on devices that already have it.
set -euo pipefail
cd "$(dirname "$0")/.."
FORCE=0
[[ "${1:-}" == "--force" ]] && FORCE=1

# Every place that carries the version must agree.
python3 -I - <<'EOF'
import json, re, sys
bp = json.load(open("src/behavior_pack/manifest.json"))
rp = json.load(open("src/resource_pack/manifest.json"))
v = bp["header"]["version"]
s = ".".join(map(str, v))
bad = []
for m in bp["modules"]:
    if m["version"] != v: bad.append(f'BP module {m["type"]}: {m["version"]}')
if rp["header"]["version"] != v: bad.append(f'RP header: {rp["header"]["version"]}')
for m in rp["modules"]:
    if m["version"] != v: bad.append(f'RP module {m["type"]}: {m["version"]}')
for d in bp.get("dependencies", []):
    if d.get("uuid") == rp["header"]["uuid"] and d["version"] != v: bad.append(f'BP -> RP dependency: {d["version"]}')
js = re.search(r'export const VERSION = "([^"]+)"', open("src/behavior_pack/scripts/main.js").read())
if not js or js.group(1) != s: bad.append(f'main.js VERSION: {js and js.group(1)}')
pkg = json.load(open("package.json"))["version"]
if pkg != s: bad.append(f'package.json: {pkg}')
if bad:
    sys.exit("error: version mismatch (BP header is %s):\n  " % s + "\n  ".join(bad))
EOF

VERSION=$(python3 -c 'import json;print(".".join(map(str,json.load(open("src/behavior_pack/manifest.json"))["header"]["version"])))')
OUT="dist/PrankChest-v$VERSION.mcaddon"

# A version is handed out once any tag names it — the release v0.5.1 or a pre-release like v0.5.1-beta. Devices keep
# a pack of the same version (imported or sent by a server), so changed sources need a new version.
for TAG in $(git tag -l "v$VERSION" "v$VERSION-*"); do
  if ! git diff --quiet "$TAG" -- src/ || [[ -n "$(git ls-files --others --exclude-standard -- src/)" ]]; then
    if [[ $FORCE != 1 ]]; then
      echo "error: src/ differs from tag $TAG, but the version is still $VERSION." >&2
      echo "       Bump the version (manifests, main.js VERSION, package.json) — devices ignore a" >&2
      echo "       re-import of the same version. Use --force only for a local experiment." >&2
      exit 1
    fi
    echo "warning: --force: building $VERSION from sources that differ from tag $TAG" >&2
  fi
done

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

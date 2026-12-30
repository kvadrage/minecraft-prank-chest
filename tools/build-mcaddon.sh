#!/usr/bin/env bash
# Build dist/PrankChest-v<version>.mcaddon from src/behavior_pack + src/resource_pack.
# Double-click the result (or open it with Minecraft) to import the addon.
#
#   tools/build-mcaddon.sh           # refuses to build if the versions disagree, or if src/
#                                    # changed since the tag of this version was released
#   tools/build-mcaddon.sh --force   # build anyway (local experiments only — never ship that)
#
# Minecraft keeps every imported version of a pack side by side; one with a version it already has is refused
# ("duplicate pack"). So a changed build needs a new version number, and the number is part of the pack's name:
# the list in the world's settings shows only the icon and the name.
set -euo pipefail
cd "$(dirname "$0")/.."
FORCE=0
[[ "${1:-}" == "--force" ]] && FORCE=1
# The guard below needs the git tags: outside a git repository it would pass silently.
if ! git rev-parse --git-dir >/dev/null 2>&1 && [[ $FORCE != 1 ]]; then
  echo "error: not a git repository — the version guard needs the tags (git init + commit; --force = local experiment)" >&2
  exit 1
fi

# Every place that carries the version must agree.
python3 -I - <<'EOF'
import json, os, re, sys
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
for kind, m in (("BP", bp), ("RP", rp)):
    if not m["header"]["name"].endswith(" " + s): bad.append(f'{kind} name must end with the version: {m["header"]["name"]!r}')
    if re.findall(r"\d+\.\d+\.\d+", m["header"]["description"]) != [s]: bad.append(f'{kind} description must name the version once: {m["header"]["description"]!r}')
# The README's install guide: the file's name, the pack's name in the game's lists, the number for a server's lists.
title = re.escape(bp["header"]["name"].removesuffix(" " + s))
readme = open("README.md", encoding="utf-8").read() if os.path.exists("README.md") else ""
for m in re.finditer(r"-v(\d+\.\d+\.\d+)\.mcaddon|(?:%s(?: Resources)?|P-Book) (\d+\.\d+\.\d+)|\[(\d+, \d+, \d+)\]" % title, readme):
    if (m[1] or m[2] or m[3].replace(", ", ".")) != s: bad.append(f'README.md line {readme.count(chr(10), 0, m.start()) + 1}: {m[0]}')
if bad:
    sys.exit("error: version mismatch (BP header is %s):\n  " % s + "\n  ".join(bad))
EOF

# Release hygiene: pack icons (the same picture in BP and RP, no watermark), no scaffold placeholders left.
for p in behavior_pack resource_pack; do
  if [[ ! -s "src/$p/pack_icon.png" && $FORCE != 1 ]]; then
    echo "error: src/$p/pack_icon.png is missing (the same picture in BP and RP; --force = local experiment)" >&2
    exit 1
  fi
done
if [[ -s src/behavior_pack/pack_icon.png && -s src/resource_pack/pack_icon.png ]] && ! cmp -s src/behavior_pack/pack_icon.png src/resource_pack/pack_icon.png; then
  echo "warning: the BP and RP pack_icon.png differ" >&2
fi
if grep -Eq '"you"|github\.com/you/repo|you@example\.com' src/behavior_pack/manifest.json src/resource_pack/manifest.json README.md 2>/dev/null && [[ $FORCE != 1 ]]; then
  echo "error: scaffold placeholders left (manifest metadata authors/url, README contact) — fill them in" >&2
  exit 1
fi

VERSION=$(python3 -c 'import json;print(".".join(map(str,json.load(open("src/behavior_pack/manifest.json"))["header"]["version"])))')
OUT="dist/PrankChest-v$VERSION.mcaddon"

# A version is handed out once any tag names it — the release v0.5.1 or a pre-release like v0.5.1-beta. Devices keep
# a pack of the same version (imported or sent by a server), so changed sources need a new version.
for TAG in $(git tag -l "v$VERSION" "v$VERSION-*" 2>/dev/null); do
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
# The same sources give the same file, byte for byte, so building again never replaces a file that was tested or handed
# out with one of another checksum: every entry has the date of the last commit that touched src/, in a fixed order.
export TZ=UTC
WHEN=$(git log -1 --format=%cd --date=format-local:%Y%m%d%H%M.%S -- src 2>/dev/null || true)
find "$TMP" -exec touch -t "${WHEN:-$(date +%Y%m%d%H%M.%S)}" {} +
(cd "$TMP" && find PrankChest_BP PrankChest_RP | LC_ALL=C sort | zip -qX "$OLDPWD/$OUT" -@)
rm -rf "$TMP"
echo "$OUT"

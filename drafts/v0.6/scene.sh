#!/usr/bin/env bash
# A throw-away server with the drafts of 0.6 (drafts/v0.6), in a fresh flat world with cheats and simulated players.
#
#   drafts/v0.6/scene.sh start bots            # offline, RakNet, 127.0.0.1:19141 — for the bedrock-protocol bots
#   drafts/v0.6/scene.sh start client [LAN IP] # online, NetherNet, port 19155 — for the retail game (one session at a time)
#   drafts/v0.6/scene.sh do bots '{"id":1,"op":"faces"}'     # a director's command (film/director.js), prints the answer
#   drafts/v0.6/scene.sh console bots "say hi" | log bots | stop bots
#
# YARD=1 start …: the yard to try the chests in (yard/yard.js, signs in Russian) instead of the film set.
# BDS=<version> picks the server (default 1.26.66.1 for bots, 1.26.71.1 for the client); it is copied from tests/e2e/.data-<version>.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; root="$(cd "$here/../.." && pwd)"
op="${1:?start|do|console|log|stop}"; kind="${2:?bots|client}"
case "$kind" in bots) version="${BDS:-1.26.66.1}"; port=19141;; client) version="${BDS:-1.26.71.1}"; port=19155;; *) echo "bots or client" >&2; exit 2;; esac
set=film; [[ -z "${YARD:-}" ]] || set=yard
port="${PORT:-$port}"; name="prankchest-draft-$kind${TAG:-}"; dir="$here/.scene/$kind${TAG:-}" # TAG + PORT: several bot servers side by side

case "$op" in
  console) shift 2; BDS_CONTAINER="$name" "$root/tests/e2e/bds-cmd.sh" "$@"; exit;;
  do) # one console line, then the answer with the same id
    id="$(python3 -c 'import json,sys; print(json.loads(sys.argv[1])["id"])' "$3")"
    BDS_CONTAINER="$name" "$root/tests/e2e/bds-cmd.sh" "scriptevent prankdraft:do $3"
    for ((i=0; i<40; i++)); do
      if line="$(docker logs --since 20s "$name" 2>&1 | grep -F "DRAFT {\"id\":$id" | tail -1)" && [[ -n "$line" ]]; then echo "${line#*DRAFT }"; exit 0; fi
      sleep 0.25
    done
    echo "no answer" >&2; exit 1;;
  log) docker logs "$name" 2>&1; exit;;
  stop) docker logs "$name" > "$dir.log" 2>&1 || true; docker rm -f "$name" >/dev/null; echo "stopped, log: $dir.log"; exit;;
  start) ;;
  *) echo "start|do|console|log|stop" >&2; exit 2;;
esac

[[ -z "$(docker ps -aq --filter "name=^$name$")" ]] || { echo "$name exists, stop it first" >&2; exit 1; }
if docker ps --format '{{.Names}} {{.Ports}}' | grep -E ":$port->"; then echo "port $port is taken (see above)" >&2; exit 1; fi
cache="$root/tests/e2e/.data-$version"; binary="bedrock_server-$version"
[[ -x "$cache/$binary" ]] || { echo "no server $version in $cache" >&2; exit 1; }
rm -rf "$dir"; mkdir -p "$dir/worlds/scene" "$dir/development_behavior_packs" "$dir/resource_packs"
for asset in "$binary" behavior_packs resource_packs config/default data definitions packetlimitconfig.json profanity_filter.wlist; do
  [[ -e "$cache/$asset" ]] || continue
  mkdir -p "$(dirname "$dir/$asset")"; rm -rf "${dir:?}/$asset"; cp -Rc "$cache/$asset" "$dir/$asset"
done
cp "$cache/worlds/prank-e2e/level.dat" "$dir/worlds/scene/level.dat" # flat, with the Beta APIs experiment (simulated players)
cp -R "$here/behavior_pack" "$dir/development_behavior_packs/draft_bp"; cp "$here/$set"/*.js "$dir/development_behavior_packs/draft_bp/scripts/"
cp -R "$here/film/structures" "$dir/development_behavior_packs/draft_bp/structures"
cp -R "$here/resource_pack" "$dir/resource_packs/draft_rp"
python3 - "$dir" "$set" <<'PY'
import hashlib, json, pathlib, sys
d = pathlib.Path(sys.argv[1]); bp, rp = d / "development_behavior_packs/draft_bp", d / "resource_packs/draft_rp"
h = hashlib.sha1()
for p in sorted(p for q in (bp, rp) for p in q.rglob("*") if p.is_file()): h.update(str(p.relative_to(d)).encode() + p.read_bytes())
v = [0, 6, 1000 + int(h.hexdigest()[:8], 16) % 60000]  # a client keeps a pack by uuid + version: any change needs a new one
rid = json.loads((rp / "manifest.json").read_text())["header"]["uuid"]
for kind, pack in (("behavior", bp), ("resource", rp)):
    m = json.loads((pack / "manifest.json").read_text())
    for part in [m["header"], *m["modules"], *[x for x in m.get("dependencies", []) if x.get("uuid") == rid]]: part["version"] = v
    if kind == "behavior":
        if sys.argv[2] == "film": m["dependencies"].append({"module_name": "@minecraft/server-gametest", "version": "1.0.0-beta"})
        next(x for x in m["modules"] if x["type"] == "script")["entry"] = f"scripts/{sys.argv[2]}_entry.js"
    (pack / "manifest.json").write_text(json.dumps(m, indent=1))
    (d / f"worlds/scene/world_{kind}_packs.json").write_text(json.dumps([{"pack_id": m["header"]["uuid"], "version": v}]))
print("packs", ".".join(map(str, v)))
PY
echo '[]' > "$dir/allowlist.json"; echo '[]' > "$dir/permissions.json"
cat > "$dir/server.properties" <<EOP
server-name=Prank Chest drafts
level-name=scene
gamemode=survival
difficulty=easy
allow-cheats=true
default-player-permission-level=operator
texturepack-required=true
content-log-console-output-enabled=true
content-log-level=verbose
enable-lan-visibility=false
EOP
if [[ $kind == bots ]]; then
  printf 'online-mode=false\nserver-port=19132\ntransport=raknet\n' >> "$dir/server.properties"; publish=(--publish "127.0.0.1:$port:19132/udp")
else
  ip="${3:-$(ipconfig getifaddr en0 || ipconfig getifaddr en1)}"
  printf 'online-mode=true\nserver-port=%s\nserver-udp-ports=%s:%s:%s\ntransport=nethernet\n' "$port" "$ip" "$port" "$port" >> "$dir/server.properties"
  publish=(--publish "$port:$port/tcp" --publish "$port:$port/udp")
fi
docker run --detach --no-healthcheck --platform linux/amd64 --pull=never --name "$name" --workdir /data "${publish[@]}" \
  --volume "$dir:/data" --env LD_LIBRARY_PATH=. --entrypoint /bin/bash itzg/minecraft-bedrock-server:latest \
  -c 'mkfifo /tmp/con && exec 3<>/tmp/con && exec "./$1" <&3' _ "$binary" >/dev/null
for ((n=0; n<120; n++)); do
  if docker logs "$name" 2>&1 | grep -q 'Server started' && docker logs "$name" 2>&1 | grep -q 'PrankChest\] v0.6.0 loaded'; then
    echo "BDS $version is up: $name, port $port"; docker logs "$name" 2>&1 | grep -iE 'error|warn' | grep -v 'loaded (drafts' | head -40 || true; exit 0
  fi
  sleep 1
done
docker logs "$name" 2>&1 | tail -30 >&2; exit 1

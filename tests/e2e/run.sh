#!/usr/bin/env bash
# End-to-end test of the Prank Chest addon on a headless Bedrock Dedicated Server.
#
#   tests/e2e/run.sh                 # BDS 1.26.13.1 (default), full suite + restart test
#   BDS_VERSION=1.26.66.1 tests/e2e/run.sh
#   tests/e2e/run.sh --keep          # leave the server running afterwards
#   BDS_VERSION=1.21.100.7 tests/e2e/run.sh --smoke   # oldest supported game (Script API 2.1.0): load + script-only checks
#   tests/e2e/run.sh --nocheats      # cheats OFF: the tests tagged { nocheats: true } (the players' /prankchest: commands)
#   tests/e2e/run.sh --bots          # cheats OFF, REAL clients (bedrock-protocol bots, tests/e2e/bot): the P-Book and the
#                                    # commands (run_bots.mjs, V1–V10), then the chests that bite and shuffle (run_kinds.mjs)
#   E2E_ONLY="placing,pistons" tests/e2e/run.sh   # only the tests whose names contain one of these, without the restart
#   E2E_RUN=<name> tests/e2e/run.sh  # beside other runs: own container, port, build and copy of the server
#                                    # (tests/e2e/all.mjs runs everything that way)
#
# Requires Docker. First run downloads the itzg/minecraft-bedrock-server image and the
# BDS build (accepts the Minecraft EULA via EULA=TRUE in docker-compose.yml).
# Exit code 0 = every check passed.
set -euo pipefail
cd "$(dirname "$0")"

export BDS_VERSION="${BDS_VERSION:-1.26.13.1}"
KEEP=0
SMOKE=0
NOCHEATS=0
BOTS=0
for a in "$@"; do
  [[ "$a" == "--bots" ]] && BOTS=1 && NOCHEATS=1
  [[ "$a" == "--keep" ]] && KEEP=1
  [[ "$a" == "--smoke" ]] && SMOKE=1   # script-only checks, for BDS builds without world-level simulated players (< 1.21.120)
  [[ "$a" == "--nocheats" ]] && NOCHEATS=1
done
if [[ $NOCHEATS == 1 ]]; then export ALLOW_CHEATS=false; else export ALLOW_CHEATS=true; fi
if [[ $BOTS == 1 && -z "${BOT_PROTOCOL:-}" ]]; then
  # protocol of the bots' client (bedrock-protocol 3.61.0 knows up to 1.26.60): BDS 1.26.13.x = 1.26.10 (944), 1.26.66.x = 1.26.60
  case "$BDS_VERSION" in
    1.21.10?.*) export BOT_PROTOCOL=1.21.100;;
    1.26.6*) export BOT_PROTOCOL=1.26.60;;
    1.26.1*) export BOT_PROTOCOL=1.26.10;;
    *) echo "run.sh --bots: no bot protocol known for BDS $BDS_VERSION (verified: 1.21.100.x, 1.26.13.x, 1.26.66.x); set BOT_PROTOCOL=<x.y.z> to try one" >&2; exit 2;;
  esac
fi
C=prankchest-bds
DATA=".data-$BDS_VERSION"
BUILD=".build"
if [[ -n "${E2E_RUN:-}" ]]; then
  [[ "$E2E_RUN" =~ ^[a-z0-9.-]+$ ]] || { echo "E2E_RUN: small letters, digits, dots and dashes only" >&2; exit 2; }
  C="prankchest-bds-$E2E_RUN"
  BUILD=".build/run-$E2E_RUN"
  if grep -qx "$C" <(docker ps --format '{{.Names}}'); then echo "a run named $E2E_RUN is going on" >&2; exit 2; fi
  if grep -q "^true.*/$DATA " <(docker inspect prankchest-bds --format '{{.State.Running}} {{range .Mounts}}{{.Source}} {{end}}' 2>/dev/null); then
    echo "prankchest-bds is using $DATA right now, it can't be copied" >&2; exit 2
  fi
  grep -qs gametest "$DATA/worlds/prank-e2e/level.dat" || { echo "no server files for $BDS_VERSION yet: run it once without E2E_RUN" >&2; exit 2; }
  rm -rf "$BUILD"
  mkdir -p "$BUILD"
  cp -cR "$DATA" "$BUILD/data" 2>/dev/null || cp -R "$DATA" "$BUILD/data" # -c: a clone, it takes no time and no space
  DATA="$BUILD/data"
  export COMPOSE_PROJECT_NAME="prankchest-e2e-${E2E_RUN//./-}" E2E_DATA="./$DATA"
  export E2E_BOT_PORT="${E2E_BOT_PORT:-$(python3 -I -c 'import socket; s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')}"
fi
export BDS_CONTAINER="$C" E2E_BUILD="./$BUILD/prank_chest_bp"
WORLD="$DATA/worlds/prank-e2e"
LOG_OUT="$(pwd)/$BUILD/e2e-$BDS_VERSION.log"
finish() { # a run with a name tidies up, however it ends: only logs, pages and the test pack stay
  [[ $KEEP == 1 || -z "${E2E_RUN:-}" ]] && return
  docker logs "$C" > "$BUILD/server.log" 2>&1 || true # all of it: when something hangs, the reason stands only here
  docker compose down --timeout 5 >/dev/null 2>&1 || true
  rm -rf "$DATA"
}
trap finish EXIT

log_lines() { docker logs "$C" 2>&1 | wc -l | tr -d ' '; }
since() { docker logs "$C" 2>&1 | tail -n +"$1"; }
# Not "since … | grep -q": grep stops at the match, the pipe breaks, and with pipefail that counts as "not found" as soon as a
# lot of log follows the match.
wait_for() { # <start-line> <regex> <timeout-seconds>
  local start=$1 re=$2 t=$3
  for ((i = 0; i < t; i += 2)); do
    grep -qE "$re" <(since "$start") && return 0
    grep -qx "$C" <(docker ps --format '{{.Names}}') || { echo "container stopped" >&2; return 1; }
    sleep 2
  done
  echo "timeout waiting for: $re" >&2
  return 1
}

python3 build_test_pack.py

# ── first boot: create the world, enable Beta APIs (simulated players), attach pack ──
if [[ ! -f "$WORLD/level.dat" ]]; then
  echo "== first boot of BDS $BDS_VERSION (downloads the server)"
  docker compose up -d >/dev/null
  wait_for 1 "Server started" 900
  docker compose stop >/dev/null
fi
# The bots meet a world that is Creative by itself, as many a player's is; those who play Survival there are told to.
MODE=--survival; if [[ $BOTS == 1 ]]; then MODE=--creative; fi
if ! python3 -I enable_beta_apis.py "$WORLD/level.dat" $MODE --check; then
  docker compose stop >/dev/null 2>&1 || true
  python3 -I enable_beta_apis.py "$WORLD/level.dat" $MODE
fi
if [[ $BOTS == 1 && -f "$DATA/server.properties" ]]; then
  # the bots speak RakNet (jsp-raknet); BDS >= 1.26.5x defaults to NetherNet but still offers RakNet
  if grep -q '^transport=' "$DATA/server.properties"; then sed -i '' 's/^transport=.*/transport=raknet/' "$DATA/server.properties"; fi
fi
python3 - "$WORLD" <<'EOF'
import json, sys, pathlib
import os
m = json.loads(pathlib.Path(os.environ["E2E_BUILD"], "manifest.json").read_text())
pathlib.Path(sys.argv[1], "world_behavior_packs.json").write_text(
    json.dumps([{"pack_id": m["header"]["uuid"], "version": m["header"]["version"]}]))
EOF

echo "== starting BDS $BDS_VERSION"
docker compose up -d >/dev/null
S=$(( $(log_lines) + 1 ))
docker compose restart >/dev/null   # always pick up the freshly built pack
wait_for "$S" "PrankChest\] v[0-9.]+ loaded" 600
LOAD_ERRORS=$(since "$S" | grep -E "\[(ERROR)\]|\]\[error\]|-error|Error" | grep -v "PRANK_E2E" || true)
PLAYED=$(( $(log_lines) + 1 ))

run_event() { # <scriptevent id> <done-regex> <timeout>
  local s
  s=$(( $(log_lines) + 1 ))
  # console input is occasionally dropped right after a (re)start — resend until acknowledged
  local sent=0
  for attempt in 1 2 3 4 5 6; do
    ./bds-cmd.sh "scriptevent $1"
    if wait_for "$s" "Script event ${1%% *} has been sent" 10 2>/dev/null; then sent=1; break; fi
  done
  [[ $sent == 1 ]] || { echo "server never acknowledged scriptevent $1" >&2; return 1; }
  wait_for "$s" "$2" "$3"
  since "$s" >> "$LOG_OUT"
}

: > "$LOG_OUT"
if [[ $SMOKE == 1 ]]; then
  echo "== smoke test"
  run_event prankchest_test:smoke '"phase":"smoke"' 300
elif [[ $BOTS == 1 ]]; then
  echo "== real-client bots (cheats off)"
  bot/setup.sh >/dev/null
  # BOT_PROTOCOL: chosen (or refused) at the top of this script
  # On the oldest game only the new chests: there they are the only test with a player, and nobody has tried the rest there.
  BOTS_LEFT="" # a program that never got to its end: what it hadn't tried by then would be missing without a word
  bots() { node "bot/$1.mjs" >> "$LOG_OUT" 2>&1 || BOTS_LEFT+="${BOTS_LEFT:+, }$1 (exit code $?)"; }
  [[ "$BDS_VERSION" == 1.21.10?.* ]] || bots run_bots
  bots run_kinds
  grep -E 'PRANK_E2E \{"done"' "$LOG_OUT" || true
elif [[ $NOCHEATS == 1 ]]; then
  echo "== cheats off: the players' commands"
  run_event "prankchest_test:run #nocheats" 'PRANK_E2E \{"done"' 600
else
echo "== running suite${E2E_ONLY:+: $E2E_ONLY}"
run_event "prankchest_test:run${E2E_ONLY:+ $E2E_ONLY}" 'PRANK_E2E \{"done"' 1500
if [[ -z "${E2E_ONLY:-}" ]]; then
echo "== persistence: phase A"
run_event prankchest_test:persist_a '"phase":"A"' 300
echo "== restarting server"
S=$(( $(log_lines) + 1 ))
docker compose restart >/dev/null
wait_for "$S" "PrankChest\] v[0-9.]+ loaded" 600
sleep 2
echo "== persistence: phase B"
run_event prankchest_test:persist_b '"phase":"B"' 300
fi
fi

# An exception in the add-on while the tests played costs no check anything, so it has to be looked for. A form of somebody
# who has just left is the only harmless one.
PLAY_ERRORS=$(since "$PLAYED" | grep -aE '[A-Za-z]*Error: |Unhandled|ran with error' | grep -avE 'PRANK_E2E|PRANK_BOT|Player quit before responding' | sed -E 's/^\[[0-9-]+ [0-9:]+ //' | sort | uniq -c | head -20 || true)

[[ $KEEP == 1 ]] || docker compose stop >/dev/null

# ── the P-Book pages the scripted players saw, as readable text, every language ──
RENDER_OK=1
node render_forms.mjs "$LOG_OUT" "$DATA/resource_packs/vanilla/texts" "$BUILD" || RENDER_OK=0

# ── report ──
python3 - "$LOG_OUT" "$BDS_VERSION" "$LOAD_ERRORS" "$RENDER_OK" "$PLAY_ERRORS" "${BOTS_LEFT:-}" <<'EOF'
import json, re, sys
path, version, load_errors, render_ok, play_errors, bots_left = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4] == "1", sys.argv[5], sys.argv[6]
checks, bad, dones = [], [], []
for line in open(path, encoding="utf-8", errors="replace"):
    if "PRANK_E2E {" not in line:
        continue
    m = re.search(r"PRANK_E2E (\{.*\})\s*$", line)
    try:
        o = json.loads(m.group(1)) if m else None
    except ValueError:
        o = None
    if o is None:
        bad.append(line.strip()[:200])
        continue
    if "check" in o:
        checks.append(o)
    if o.get("done"):
        dones.append(o)
failed = [c for c in checks if not c["pass"]]
if bad:
    print(f"{len(bad)} PRANK_E2E line(s) could not be parsed — a check may be missing:")
    for b in bad[:5]:
        print("   ", b)
reported = sum(d.get("failed", 0) for d in dones)
if reported != len(failed):
    print(f"the suite reported {reported} failure(s), the log has {len(failed)}")
for c in checks:
    print(("  PASS " if c["pass"] else "  FAIL ") + f'{c["test"]} :: {c["check"]}' +
          ("" if c["pass"] else f'   detail={json.dumps(c.get("detail"))[:300]}'))
print()
if load_errors.strip():
    print("Content-log errors while loading:\n" + load_errors)
if play_errors.strip():
    print("Script errors while the tests played:\n" + play_errors)
if bots_left:
    print("  FAIL a bot program ended before its time: " + bots_left)
if not render_ok:
    print("P-Book pages: render_forms failed — missing lang keys or values, coloured button labels or characters outside the pixel font (see above)")
print(f"BDS {version}: {len(checks) - len(failed)}/{len(checks)} checks passed")
sys.exit(1 if failed or load_errors.strip() or play_errors.strip() or bots_left or not checks or not render_ok or bad or reported != len(failed) else 0)
EOF

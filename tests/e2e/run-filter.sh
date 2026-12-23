#!/usr/bin/env bash
# Usage: ./run-filter.sh ["name1,name2"]
# Rebuilds the test pack, hot-reloads scripts in the running test server and runs the
# E2E tests whose names contain one of the given substrings (all tests if omitted).
# E2E_RUN=<name> ./run-filter.sh …   for the server of a run with a name (E2E_RUN=<name> ./run.sh --keep)
set -euo pipefail
cd "$(dirname "$0")"
C="prankchest-bds${E2E_RUN:+-$E2E_RUN}"
export BDS_CONTAINER="$C" E2E_BUILD="./.build/${E2E_RUN:+run-$E2E_RUN/}prank_chest_bp" # the pack this server looks at
python3 build_test_pack.py >/dev/null
START=$(( $(docker logs "$C" 2>&1 | wc -l) + 1 ))
./bds-cmd.sh reload
for i in $(seq 1 60); do docker logs "$C" 2>&1 | tail -n +"$START" | grep -q "PRANK_E2E_LOADED" && break; sleep 1; done
if docker logs "$C" 2>&1 | tail -n +"$START" | grep -q "Custom Command reload failed"; then # parameters or only the description
  echo "A /prankchest: command has changed, and /reload can't take that over: docker restart $C, then once more." >&2; exit 3
fi
sleep 2
for attempt in 1 2 3; do
  ./bds-cmd.sh "scriptevent prankchest_test:run ${1:-}"
  for i in $(seq 1 10); do
    docker logs "$C" 2>&1 | tail -n +"$START" | grep -q "Script event prankchest_test:run has been sent" && break 2
    sleep 1
  done
done
for i in $(seq 1 600); do
  docker logs "$C" 2>&1 | tail -n +"$START" | grep -q 'PRANK_E2E {"done"' && break
  sleep 2
done
docker logs "$C" 2>&1 | tail -n +"$START" | grep -E "PRANK_E2E|PrankChest|ERROR" \
  | sed -E 's/^\[[0-9-]+ [0-9:]+ //; s/\[Scripting\] //' | cut -c1-420

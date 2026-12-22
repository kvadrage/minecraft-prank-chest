# End-to-end tests (headless Bedrock Dedicated Server)

Runs the real addon inside **Bedrock Dedicated Server** in Docker and drives it with
GameTest **simulated players**: they place prank chests from the item, store items, break
chests, blow them up, push them with pistons, feed them with hoppers, and the server is
restarted mid-test to check persistence. Works on macOS (Apple Silicon) and Linux.

```bash
node tests/e2e/all.mjs                    # everything below on every supported game version, side by side
node tests/e2e/all.mjs full bots          # only the runs whose name contains one of these words

tests/e2e/run.sh                          # BDS 1.26.13.1
BDS_VERSION=1.26.66.1 tests/e2e/run.sh    # any other BDS build
tests/e2e/run.sh --keep                   # leave the server running afterwards
tests/e2e/run-filter.sh "double,piston"   # hot-reload + run only matching tests (server must be running)
tests/e2e/run.sh --nocheats               # the commands in a world without cheats
tests/e2e/run.sh --bots                   # real clients (see bot/)
BDS_VERSION=1.21.100.7 tests/e2e/run.sh --smoke   # the oldest game version: does it load and work
node tests/e2e/two_versions.mjs 1.26.71.1 # this version and the released ones active in the same world
```

Exit code `0` means every check passed and the content log had no errors while loading.
The full log of the last run is in `tests/e2e/.build/e2e-<version>.log`.

`all.mjs` gives every run a server of its own: with `E2E_RUN=<name>` set, `run.sh` and `two_versions.mjs` use their own
container (`prankchest-bds-<name>`), port, build and a copy of `.data-<version>/`, and remove them at the end. The logs
stay in `.build/run-<name>/`, the output in `.build/run-<name>.txt`. All runs test the source as it was at the start.
Four servers at a time, each takes up to a gigabyte (`SERVERS=2` for a smaller computer). The first time, each version
needs one ordinary `run.sh`, which downloads the server.

## What it needs

* Docker. On Apple Silicon the `linux/amd64` image is used (Docker runs it with Rosetta;
  the image's arm64/box64 variant crashes).
* First run downloads the `itzg/minecraft-bedrock-server` image (~80 MB) and the BDS
  build (~85–100 MB), and accepts the Minecraft EULA (`EULA=TRUE` in `docker-compose.yml`).

## How it works

| File | Role |
|---|---|
| `docker-compose.yml` | BDS container, flat world `prank-e2e`, cheats on, per-version data dir `.data-<version>/` |
| `build_test_pack.py` | Copies `src/behavior_pack` to `.build/prank_chest_bp`, adds the tests and a dependency on `@minecraft/server-gametest` |
| `enable_beta_apis.py` | Turns on the *Beta APIs* experiment in the test world's `level.dat` (needed for simulated players) |
| `scripts/e2e_tests.js` | The test suite (`scriptevent prankchest_test:run`, `persist_a`, `persist_b`) |
| `bds-cmd.sh` | Sends a console command to the server |
| `run.sh` | Builds, boots, runs the suite, restarts the server for the persistence test, prints a report |
| `all.mjs` | Every run on every supported version, side by side |
| `render_forms.mjs` | Turns the forms the scripted player saw into readable pages, one file per language (`.build/forms-<lang>.md`) |
| `two_versions.mjs` | Its own servers (`prankchest-two-…`): this version next to the real 0.5.1 and 0.4.0 (from their git tags) and a made-up later one. Needs `.data-<version>/` from an earlier `run.sh`; about 11 minutes per game version |

The tests live **inside a test build of the addon's own pack** because simulated players
only appear as real `Player` objects in packs that bind `@minecraft/server-gametest`, and
world dynamic properties are per pack. The test build is never shipped.

Results are printed by the scripts as `PRANK_E2E {...}` lines in the server log.

# End-to-end tests (headless Bedrock Dedicated Server)

Runs the real addon inside **Bedrock Dedicated Server** in Docker and drives it with
GameTest **simulated players**: they place prank chests from the item, store items, break
chests, blow them up, push them with pistons, feed them with hoppers, and the server is
restarted mid-test to check persistence. Works on macOS (Apple Silicon) and Linux.

```bash
node tests/e2e/all.mjs                    # what every change needs, side by side (16 runs, a good 15 minutes)
node tests/e2e/all.mjs release            # what a release needs: more game versions (37 runs, an hour and more)
node tests/e2e/all.mjs full bots          # only the runs whose name contains one of these words

tests/e2e/run.sh                          # the full suite on BDS 1.26.13.1
BDS_VERSION=1.26.66.1 tests/e2e/run.sh    # … on any other BDS build
tests/e2e/run.sh --keep                   # leave the server running afterwards
tests/e2e/run-filter.sh "double,piston"   # hot-reload + run only matching tests (server must be running)
E2E_ONLY="double,piston" tests/e2e/run.sh # only matching tests on a fresh server, without the restart test
tests/e2e/run.sh --nocheats               # the commands in a world without cheats
tests/e2e/run.sh --bots                   # real clients (see bot/)
BDS_VERSION=1.21.100.7 tests/e2e/run.sh --smoke   # the oldest game version: does it load and work
node tests/e2e/two_versions.mjs 1.26.71.1 # this version and the released ones active in the same world
```

Exit code `0` means: every check passed, the server's log has no script errors, neither from loading nor from playing, and
every bot program got to its end. The full log of the last run is in `tests/e2e/.build/e2e-<version>.log`.

`all.mjs` plays the full suite on 1.26.71.1 and 1.26.13.1, the commands without cheats, the real clients, the oldest game
and `two_versions.mjs` on 1.26.71.1. With `release` it also plays the full suite on 1.26.66.1, `two_versions.mjs` on the
three other versions, and 400 random worlds in the stand-in for the game (`tests/model/`; `npm test` plays the first few).

Every one of these runs has a server of its own. With `E2E_RUN=<name>` set, `run.sh` uses the container
`prankchest-bds-<name>`, a free port, its own build and a copy of `.data-<version>/`; `two_versions.mjs` calls its servers
`prankchest-bds-<name>-<version>-<chain>`. Servers and copies are gone at the end. What stays is the output,
`.build/run-<name>.txt`, and the folder `.build/run-<name>/`: the log, all that the server said (`server.log`), the pages
(`forms-<lang>.md`) and the test pack. To look into something afterwards:

```bash
E2E_RUN=look BDS_VERSION=1.26.71.1 tests/e2e/run.sh --keep   # a run with a name, its server stays
E2E_RUN=look tests/e2e/run-filter.sh "piston"                # tests on that server
```

All runs test the source as it was at the start. Four servers at a time, each takes up to a gigabyte (`SERVERS=2` for a
smaller computer). Only one `all.mjs` at a time: a second one says so and stops. The first time, each version needs one
ordinary `run.sh`, which downloads the server.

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
| `enable_beta_apis.py` | Turns on the *Beta APIs* experiment in the test world's `level.dat` (needed for simulated players) and says what the world is by itself: Survival, for the bots Creative (`GameType`; `gamemode=` in server.properties only counts for a world still to be made) |
| `scripts/e2e_tests.js` | The test suite (`scriptevent prankchest_test:run`, `persist_a`, `persist_b`) |
| `scripts/kinds_tests.js`, `scripts/habits_tests.js` | The chests that bite and shuffle: records, drops, pistons; and what they do |
| `scripts/clock.js` | Loaded before the add-on: how long its ticks take |
| `bot/` | Real clients (bedrock-protocol): `run_bots.mjs` = the P-Book, the commands, placing; `run_kinds.mjs` = the chests that bite and shuffle; `lib.mjs`, `items.mjs`, `hands.mjs` = the client |
| `make_box.mjs`, `structures/pc/box.mcstructure` | A chest with things no command can make: filled bundles, written books, maps, locked items |
| `bds-cmd.sh` | Sends a console command to the server |
| `run.sh` | Builds, boots, runs the suite, restarts the server for the persistence test, prints a report |
| `all.mjs` | The runs that a change or a release needs, side by side |
| `render_forms.mjs` | Turns the forms the scripted player saw into readable pages, one file per language (`forms-<lang>.md` beside the log) |
| `two_versions.mjs` | Its own servers (`prankchest-two-<version>-<chain>`): this version next to the real 0.6.3, 0.5.2, 0.5.1 and 0.4.0 (from their git tags) and a made-up later one, and P-Chests switched off across restarts, an older version and a world without the add-on. Needs `.data-<version>/` from an earlier `run.sh`; about 30 minutes per game version, 7 in `all.mjs`, which plays its cases side by side. `--trial=<tag>`: instead of these a build that somebody has had on trial, its world taken over by this version (4 minutes) |

The tests live **inside a test build of the addon's own pack** because simulated players
only appear as real `Player` objects in packs that bind `@minecraft/server-gametest`, and
world dynamic properties are per pack. The test build is never shipped.

Results are printed by the scripts as `PRANK_E2E {...}` lines in the server log.

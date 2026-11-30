# Brief: a real Minecraft client under automation (research + experiment)

- Requester: Claude Code, for the owner. Executor: Codex. Base branch: `feat/v0.5-book-settings`.
- Executor branch: `codex/client-emulation`. Protocol: `docs/agents/PROTOCOL.md`. Rules: `AGENTS.md`.
- Time box: research ≤ ~2 h of work before asking the owner for any install/purchase; experiment ≤ ~1 day.

## Goal
Find out — and if it is feasible, prove with a working prototype — how to run a **real Minecraft Bedrock client**
(the actual game, rendering its UI) under automation on this Mac, connected to our test server with the Prank Chest
add-on, so that the last manual checks can be automated: what the player **sees and hears**.

## What is already automated (don't redo it)
- Headless BDS E2E in Docker with GameTest simulated players (`tests/e2e/run.sh`, 339 checks).
- A "scripted player" that records and answers the add-on's forms and renders every page as text
  (`tests/e2e/render_forms.mjs` → `tests/e2e/.build/forms-ru_RU.md`).
- Real-client **protocol** bots (`tests/e2e/run.sh --bots`, `tests/e2e/bot/`, bedrock-protocol): join like a client,
  real rights/cheats checks, real forms as JSON, item use, block placement — 65/65 on BDS 1.26.13.1 and 1.26.66.1.
  They don't render anything.

## What is left (the target of this task)
Only a rendering client can show these (QUESTIONS.md V2/V3/V5, `docs/v0.5-BETA-TEST-ru.md`):
1. how the P-Book pages look: font, line breaks, text cut off or not, button icons, the `§` colours;
2. the touch UI: the «Читать» interact button, tapping, the item's look (written-book icon with shimmer);
3. the P-Chest is indistinguishable from a vanilla chest (inventory icon, placed block, name «P-сундук» in the
   tooltip only);
4. the item-break sound on a downgrade and its loudness (optional);
5. Russian and English UI.

## Environment facts
- Host: macOS on Apple Silicon (arm64). Docker Desktop (amd64 BDS images under Rosetta). Node 24, Python 3.
- The owner plays on Windows 10/11 (Bedrock 1.26.13, Microsoft Store) and iPad (1.26.66). Purchases of Minecraft are
  per platform (an iPad copy doesn't give an Android one; the Windows copy is tied to the Microsoft account).
- LAN playtest server: `tools/playtest/start.sh` (BDS 1.26.66.1 by default, NetherNet transport, online-mode on,
  everyone operator by default, `ALLOW_CHEATS=false` possible) on TCP+UDP 19132. **Don't stop it**; if you need a
  different version, start your own with another container name/port (see PROTOCOL.md), or ask.
- A client's game version must equal the server's exactly. BDS ≥ 1.26.5x needs NetherNet for real clients
  (`transport=nethernet`, `server-udp-ports=<host LAN IP>:19132:19132` behind Docker NAT).
- The test BDS (`tests/e2e`) runs `online-mode=false`; real clients still need a signed-in Microsoft account.

## Candidates to evaluate (add others you find)
| # | Approach | What to find out |
|---|---|---|
| A | **Android Emulator (Android Studio AVD, arm64, Apple Silicon) + the official Minecraft from Google Play** + `adb` (`input tap/swipe/text`, `screencap`, `screenrecord`) | Does Minecraft install/run/render in an arm64 AVD (GLES via the host GPU)? Play Store images vs adb automation (reports say Play Store images can refuse adb on some hosts — check locally)? Joining a LAN/NetherNet server from the emulator (host LAN IP vs 10.0.2.2)? Exact version control (the Play Store auto-updates → match BDS)? Cost: an Android license (owner decision). |
| B | **Windows 11 ARM VM** (UTM or Parallels) **+ Minecraft from the Microsoft Store** (the owner's existing license) + UI automation (pywinauto / AutoHotkey / PowerShell) + screenshots | Does Bedrock run in the VM (x64 emulation on Windows ARM, GPU)? Setup size/time, licensing (Windows, Parallels)? Automation and screenshots from macOS (ssh/WinRM into the VM)? |
| C | The owner's **real Windows PC** driven remotely (agent there, or remote input) | Is it reachable? Only as an option to describe; don't touch it without the owner. |
| D | Linux launchers of the Android build (mcpelauncher, Waydroid, redroid) in Docker/VM | Reported limits: mcpelauncher supports game ≤ 1.21.73 and x86_64 macOS only (we need 1.21.100+ on arm64) — confirm from the current README and drop if still true. |
| E | Unofficial Mac ports / modified clients | Out of scope (terms of use) — list only to exclude. |

For each: works at all? evidence; setup cost (time, GB, money, owner actions); automation level (input, screenshots,
logs, deterministic waits); flakiness; version pinning; licensing/terms; how it would plug into our pipeline.

## Checks to automate once a client runs (the prototype's script)
Work on the client side through screenshots + input; set the scene on the server side through our existing hooks
(`scriptevent prankchest_test:bot {…}` on a test-build server, see `tests/e2e/bot/lib.mjs` `hook()` and
`tests/e2e/scripts/e2e_tests.js` `botHook`), or plain console commands on the playtest server.
1. Join the server; the P-Book arrives (screenshot of the hotbar + chat line «Тебе выдана P-книга…»).
2. Open the book with the «Читать» button; screenshot every page (main, 3× How it works, the 9 "What becomes what"
   sections, Never touched, Tips, Settings, Delay, Custom…), RU and EN.
3. Automatic checks on the screenshots: no raw keys (`prankchest.`), no cut-off lines (text inside the form),
   all button icons present, Russian text readable (OCR: e.g. tesseract `rus+eng`, or the macOS Vision framework),
   compare with golden screenshots (perceptual diff) to catch regressions.
4. A P-Chest placed next to a vanilla chest looks the same (crop + diff); the inventory icon is the vanilla chest's.
5. Optional: capture audio on a downgrade with the sound on; measure peak level.
Output: `artifacts/` screenshots (small), a JSON/markdown report, the scripts in this branch (e.g. `tools/client-emu/`).

## Deliverables
1. `FINDINGS.md` (template in PROTOCOL.md) with a clear recommendation: which approach, at what cost, and how it fits
   the pipeline (nightly / pre-release run, not every commit).
2. If feasible: a prototype script that does checks 1–3 end to end, its README, and real screenshots of the P-Book
   pages (these are also useful for the store page).
3. Proposed (not applied) additions to `docs/ADDON-PIPELINE.md` (a new "real rendering client" section) and to
   `tests/e2e/run.sh` (e.g. a `--client` mode).

## Done when
- FINDINGS.md answers "can we automate the visual checks, how, at what cost" with evidence, and STATUS.md is
  `state: review` on a pushed `codex/client-emulation` branch; or
- you hit an owner decision (purchase, sign-in, big install): QUESTIONS.md has it with options and a recommendation,
  STATUS.md is `blocked`, and everything not blocked is done.

## Limits (see AGENTS.md / PROTOCOL.md)
No purchases, sign-ins, passwords, 2FA, accounts — ask. Official downloads only; ask before > ~1 GB or system-level
installs. Don't stop `prankchest-play` or `prankchest-bds`; take the E2E lock for `tests/e2e/run.sh`. Don't change
`src/`. No cracked/mirrored APKs, no unofficial ports. Russian one-line messages to the owner when blocked or done.

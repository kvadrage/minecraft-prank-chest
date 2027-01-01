# Prank Chest — Claude Context

## What this project is
A Minecraft Bedrock Edition addon. A chest that looks and works exactly like a vanilla chest
(because it IS a vanilla `minecraft:chest`) but quietly downgrades items stored in it after a
configurable delay (default 1000 ticks = 50 seconds), once per item placement. That is the P-Chest; since 0.6 there are two
more, which cost nothing: the P-Chomper bites whoever taps it, the P-Shuffler moves its things about when nobody is looking.

## Current version
The working notes of every version (what went in, how it was tested, who decided what): **`docs/HISTORY.md`**. What players read:
`docs/v*-RN.md`. Here only what counts today.
- **Released:** v0.6.4 (2027-01-01, at the owner's word): "Latest" on GitHub, `PrankChest-v0.6.4.mcaddon`, sha256 e52d9eac…, the tag on
  the merge into `main`. In the stores since the same morning: CurseForge (project 1871047, `prank-chest`, file 10800183), and from there
  MCPEDL (mcpedl.com/prank-chest). Before it v0.6.3 (2026-12-29, CurseForge file 10728185) and v0.5.2 (2026-12-22).
- **Public betas**, GitHub pre-releases only: v0.6.1-beta (2026-12-24) and v0.6.2-beta (2026-12-26, sha256 50f82fd9…, tag on
  2dac7a8). The second one was built and published by Codex at the owner's word (`docs/HISTORY.md`): the version in the book's title,
  the chests handed out by the book in Creative, the other half of a double chest found without writing into it.
- **In src/: v0.6.4**, the released one, so any change in src/ is the next number: the P-Chomper bites every time ("it works badly, and not
  always", the owner, 2026-12-30), P-Chests can be switched off, everybody within 16 blocks reads "Chomp!". What it has that 0.6.3 has not:
  `docs/v0.6.4-RN.md`; how it was tested: `docs/HISTORY.md`; what only a person can still tell: top of `QUESTIONS.md`. What the next version
  should put right (three rare things, with their cures): `docs/HISTORY.md`, "The last look before the tag".
- **Rules**
  - A file that somebody has got never changes: from then on any change in src/ is the next number (a game that has a version ignores
    another one with the same number; the build guard refuses a changed src/ under a tag of its version).
  - Tags that end with `-internal` stay on this computer. Nothing goes to GitHub, CurseForge or MCPEDL, no tag, no push, without the
    owner's word for exactly that; before a stable release they get one short report with a recommendation.
  - English and Russian in-game texts are the owner's: they change only at their word, and 16 more languages follow them (translated,
    read by somebody who had nothing but the page, then held against the code; no native speaker). `npm test` says "todo" while a new
    text is still English somewhere, and fails when a released line gets another text under its old key: an exact promise gets a new key
    (`CORRECTED` in `languages.test.mjs`), a mere rewording goes into `tests/unit/reworded.json` too. It can't see a translation that
    stayed behind when a line was reworded.
  - README, notes and store page keep the disclaimer "NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR
    MICROSOFT." and the public contact kvadrage@gmail.com (given by the owner for that). License Apache-2.0. Marketplace is
    partners-only. Nothing may read like a griefing tool (CurseForge's rule), and nobody is promised achievements.
  - At the tag of a beta the README's Install section leads to that beta's own page, at a release to "latest release" and CurseForge.
  - The tester's sheet tells whoever updates a world to remove the old *Prank Chest Resources* too, or its texts win.
- Films, pictures and drafts of the store page: `dist/drafts-0.6/` (gitignored); the scripts of the walks through the retail game lie in
  `walk/` beside the emulator's SDK, also not in git. The drafts the first films were made with, a film director and a yard to try the
  chests by hand are gone from the tree: `git archive 2747a75 drafts/v0.6 | tar x -C <somewhere>`.

## Other agents (Codex …)
`AGENTS.md` (read by Codex automatically) + `docs/agents/PROTOCOL.md`: tasks are folders under `docs/agents/tasks/`
(BRIEF / STATUS / FINDINGS / QUESTIONS / artifacts), executors work on their own branch (`codex/<slug>`), shared
Docker containers and ports have owners, `tests/e2e/.lock` guards `run.sh`, accounts/purchases are the owner's.
Other add-on repos on this Mac (the next one is scaffolded from the skill) share the emulator and port 19132: an emulator
session holds the machine-wide lock `/tmp/bedrock-locks/emulator-5570`; their containers are `<ns>-bds` / `<ns>-play` under
their own compose project names (`<ns>-e2e`, `<ns>-playtest`) — ours are still the legacy `e2e` / `playtest`.
Done (2026-12-12): `2026-11-30-client-emulation` — the retail game in the Android emulator under automation
(Codex built it, Claude re-ran and merged it): `tools/client-emu/`, ADDON-PIPELINE §15, FINDINGS + screenshots there.

## Reusable playbook
`docs/ADDON-PIPELINE.md` — the whole development and test pipeline of this add-on (pack conventions, Script API
facts, architecture and UI patterns, unit/E2E/simulated players/scripted player/real-client bots/LAN playtest/beta
tester, multi-agent reviews, release, gotchas, checklists) written for reuse in other add-ons. Since 2026-12-12 the
canonical copy is the skill `bedrock-addon-pipeline` (`~/.claude/skills/bedrock-addon-pipeline/references/pipeline.md`):
lessons from any add-on repo go there, this file mirrors it. The skill's `scripts/sync_from_prank_chest.sh` copies our
tooling into its templates and examples and takes this playbook only when it is newer than the skill's copy. The skill
also scaffolds new add-ons (`scripts/new_addon.py`) and ships the review workflows (`~/.claude/workflows/addon-*.js`).

## Git workflow
- **Always work in a feature branch** (`feat/...`, `fix/...`, `docs/...`)
- **Never commit directly to `main`**
- After a push look at the check on GitHub: `gh run list -R kvadrage/minecraft-prank-chest -b <branch>`. Red means no merge. It is no
  substitute for the tests with a game server (`tests/e2e/all.mjs`), those run on this Mac
- Merge to `main` only after in-game testing passes
- Keep commits atomic with clear messages
- Sign off every commit (`git commit -s`); releases are GitHub releases with the built `.mcaddon` attached
- README, release notes and the store page are in **English only** and list the in-game languages (owner, 2026-12-21);
  internal working papers may stay Russian

## Tech stack
- `@minecraft/server` **stable 2.1.0** + `@minecraft/server-ui` **2.0.0** (v0.5; v0.4 was 1.16.0). Don't go above
  2.6.0 / server-ui 2.0.0: the user's Windows game (1.26.13) supports stable up to that (iPad 1.26.66: server 2.11.0,
  server-ui 2.3.0) — so no DDUI, no pack settings (`getPackSettings` 2.8.0), no form images yet.
  (Since 2026-12-21 the owner has no Windows device: Android, iPad on 26.71, PS5. The minimum 1.21.100 stays for now.)
  2.x vs 1.x: no `beforeEvents.itemUseOn`, `worldInitialize` → `afterEvents.worldLoad`, `isValid` is a property,
  `GameMode.Creative`, the module runs in *early execution* (world reads throw until the world is loaded).
- Target: Bedrock 1.21.100+ (`min_engine_version` 1.21.100, item `format_version` 1.21.50).
  Played on 1.26.13 (Windows package 1.26.1301.0). E2E-verified on BDS 1.26.13.1, 1.26.66.1, 1.26.70.3 and 1.26.71.1; smoke,
  bots and two_versions on 1.21.100.7 (no simulated players there).
  Retail Android (Google Play, emulator) walked through the whole P-Book in English and Russian: 1.26.70.3 (2026-12-12),
  1.26.71.1 (2026-12-21, v0.5.2, with the update of worlds from 0.5.1 and 0.4.0; 2026-12-29, the first build of 0.6.3, with worlds of
  0.5.2, 0.6.1 and 0.6.2; the file itself got a shorter walk, `docs/v0.6-DESIGN.md` §10; 2026-12-30, the file 0.6.4: new worlds and worlds of
  0.5.2 and 0.6.3).
- Behavior pack + a resource pack: lang files, since 0.6 the picture over the chests that bite and shuffle, and since 0.6.2 the
  two icons of the sound switch. **In the
  resource pack only new files under our own names: nothing at a path that the game uses, no `minecraft:icon`** (unit test
  `face.test.mjs`): the items must look exactly like a vanilla chest everywhere, incl. the inventory, and in 0.2 our textures
  replaced every chest in the world. The RP reuses the v0.2 RP uuid.

## File structure
```
src/behavior_pack/
  manifest.json                 ← uuid e39612b7… (keep the uuid: world data is tied to it); depends on the RP; the name
                                  ends with the version and the description names it (the game's pack list shows only icon + name);
                                  `metadata.product_type` "addon" in both packs (0.6): without it the RP is said to switch off
                                  Vibrant Visuals in every world with it (help pages, wiki; not seen on a device yet). Seen on retail
                                  1.26.71.1: a survival world with 0.6.0 isn't marked "Achievements disabled", with 0.5.2 it is — against
                                  Mojang's word (MCPE-242529), so README promises nothing: "don't count on achievements"
  pack_icon.png                 ← same picture in BP and RP (no watermark — keep it that way); the owner's choice, also the store avatar
  items/prank_chest.json        ← custom item: block_placer → minecraft:chest, no icon, display_name `P-Chest` (a lang key
                                  that reads as the English name — see Verified facts: BDS prints it as is in /give feedback)
  items/prank_book.json         ← P-Book (display_name `P-Book`): vanilla atlas icon book_written (from the BP item, no RP texture), menu_category
                                  none (not in creative; /give may fail < 1.21.120 — the script gives it), stack 1, glint,
                                  interact_button action.interact.read (vanilla "Read"/«Читать»)
  items/{biting,shuffle}_chest.json ← P-Chomper and P-Shuffler (0.6), made like prank_chest.json
  recipes/prank_chest.json      ← #T# / #R# / ### (planks, tripwire hook, redstone), unlock: tripwire hook; biting_chest.json has
                                  a bone in the middle, shuffle_chest.json a stick
  entities/face.json            ← the picture, `prankchest:face` (format 1.21.40, see "The chests that bite and shuffle")
  scripts/main.js               ← events, registry, double chests, drops, pistons, admin commands, P-Book wiring
  scripts/settings.js           ← pure: OPTIONS registry, v2 storage, delay parsing/formatting (no Minecraft imports)
  scripts/guide_content.js      ← pure: P-Book page model, "what becomes what" chains from the table, icons, RawMessage helpers
  scripts/book.js               ← server-ui forms (thin; rights re-checked before every write)
  scripts/commands.js           ← /prankchest:… custom commands (GameDirectors, cheatsRequired:false)
  scripts/kinds.js              ← pure: the kinds of chests (`worse` = P-Chest, `bite` = P-Chomper, `shuffle` = P-Shuffler), item and name
  scripts/keys.js               ← pure: "<dimension>|x|y|z"
  scripts/blocks.js             ← what everything asks the world: container, `otherHalf()` (found by the place in the row, never writes,
                                  `null` = can't be told now), `halves()`, neighbours, unloaded chunks
  scripts/tricks.js             ← pure: the records of the chests that bite and shuffle (`prankchest:trick|…`)
  scripts/quiet.js              ← `whyQuiet()`: off (all three) / a block on the lid / a hopper; said when placing and in the chest check
  scripts/habits.js             ← pure: every number of the bite, the eye and the shuffle (`RULES`; a unit test has them once more as
                                  the texts and the design promise them), the shy eye, room for the push and what nobody is pushed
                                  onto (`TRICKY`), what the world remembers about a player
  scripts/pictures.js           ← pure: the smile, "HA", stripes: where every stack of a P-Shuffler goes
  scripts/eyes.js               ← who is near, where do they look, who has which chest open, hints per player
  scripts/face.js               ← the picture: starts, sounds, sparks, ends (`Show`)
  scripts/{bite,shuffle}.js     ← the two habits
  scripts/prank_logic.js        ← pure slot/timer state machine (no Minecraft imports)
  scripts/downgrades.js         ← the downgrade scheme: ladders + buildTable(exists) (no Minecraft imports)
  scripts/versions.js           ← pure: two versions of the add-on in one world — who works, who sleeps (see below)
src/resource_pack/
  manifest.json                 ← uuid 084bec7c… (same uuid as the old v0.2 RP)
  texts/<19 languages>.lang     ← item names (keys `P-Chest`, `P-Book`: "P-" + the game's word) + all P-Book/settings texts; en_US is
                                  the master: same keys in the same order, same %s; no value may start/end with a space. **Never
                                  change what an existing key means — new text gets a new key** (an old RP above ours wins for its keys) —
                                  **and never remove one that a released version uses** (a server can list an old BP with this RP; unit
                                  tests hold both against the release tags; the ones only older versions, 0.4.0 to 0.6.3, use stand at the end)
  entity/, models/, animations/, animation_controllers/, render_controllers/, textures/prankchest/face.png
                                ← the picture; all but the entity file and the controllers are made by tools/face/make_face.py
  textures/prankchest/sound_{on,off}.png ← the two icons of the sound switch, made by tools/face/make_icons.py
tests/unit/                     ← node:test unit tests: prank_logic, downgrades, settings, guide_content, versions, languages, kinds,
                                  tricks, habits, pictures, face, kinds_life, once, same_as_released, scenes, rows (npm test); game_words.json = the retail
                                  client's own words per language; reworded.json = released lines worded better under their old key,
                                  because the old wording does no harm (each new wording stands there in full)
tests/model/                    ← a stand-in for the game's script modules (server.mjs, server-ui.mjs, hooks.mjs); life.mjs, the
                                  random life of a world with P-Chests: for comparing two versions of the scripts; kinds_life.mjs, the
                                  same with all kinds: knows what stands where and asks the scripts whether they know it too
tests/e2e/                      ← headless BDS + simulated-player end-to-end tests (npm run e2e, see its README);
                                  two_versions.mjs = this source together with the released versions; all.mjs = all runs side by side
tools/build-mcaddon.sh          ← builds dist/PrankChest-v<version>.mcaddon with BP + RP (npm run build); refuses if the
                                  versions disagree (manifests, names, descriptions, BP→RP dep, main.js VERSION, package.json, the README's install guide) or if src/ differs
                                  from any tag of that version — v0.5.1 or a pre-release v0.5.1-beta; also outside a git repository,
                                  without both pack_icon.png files, or with scaffold placeholders left (`--force` = local experiment only).
                                  The same src/ gives the same file, byte for byte (since 2026-12-24): a file somebody has can be told by its sha256
.github/workflows/check.yml     ← GitHub on every push and pull request (since 2026-12-30): npm ci, the type check, npm test, the file built twice
                                  with the same bytes (its sha256 is in the log). No game server there (whoever runs one accepts Mojang's EULA),
                                  nothing is uploaded, and it may only read the repository
store/curseforge/               ← CurseForge/MCPEDL page: description.md (English only, Markdown; the disclaimer is its last line),
                                  summary.txt, changelogs, CHECKLIST-ru.md (form values, image titles), images/ = real retail-game
                                  frames (2026-12-29, three of 2026-12-30, one of 2026-12-12: CHECKLIST-ru.md section 0) composed by src/make_store_images.py (banner titled "MCPEDL" 720×340), avatar
                                  400×400 = cut out of pack_icon.png; texts checked for facts and the CurseForge Anti-Griefing rule
tools/playtest/                 ← LAN Bedrock server (Docker) to join from a phone/tablet: tools/playtest/start.sh (refuses while
                                  another container holds port 19132 — e.g. another add-on's play server)
tools/client-emu/               ← real rendering client: retail Minecraft in an Android emulator (avd.sh), a disposable
                                  scene server (scene.sh, TCP+UDP 19155), the walk (capture.py + api35-*.json profiles),
                                  macOS Vision OCR/compare (vision.swift), audit.py / verify.py / selftest.sh (§15)
                                  languages/ = every page in every language, photographed in one session (README there)
                                  record.py = a film of the game with its own sound (Android's screen recorder, pressed by finger)
tools/face/                     ← make_face.py writes model, texture and animations of the picture into src/resource_pack, make_icons.py the
                                  sound switch's icons (run them after a change, a unit test compares); preview.mjs draws the picture
                                  without the game
package.json / tsconfig.json    ← dev only: `npm install`, `npm run typecheck` against @minecraft/server 2.1.0 + server-ui 2.0.0 typings; it also runs
tools/names.mjs                 ← names that don't exist in the server's tests and the bots (else they show up minutes into a run); types aren't checked there
```

## Architecture (v0.3–v0.6)
### Kinds of chests (`kinds.js`, since the work on v0.6)
Every chest of the add-on is a vanilla chest with one habit; the item that places it says which. Placing, breaking,
explosions and pistons don't know habits: a marker, a "held item", a "last one used up" and a pending drop carry the
`kind`, and main.js answers through `kindAt(key)`, `anyChests()`, `place(block, kind)`, `forget(key, reason)` and
`move(keys, vector)`. Below, "the prank item" is any item of `KINDS`. P-Chests (`worse`) keep `registry`, their records and
`processChest()`; another kind must never be saved under `prankchest:chest|` (0.5.2 and older take it for a P-Chest).
**The others** (`bite`, `shuffle`; `tricks.js`): `prankchest:trick|<dimId>|x|y|z` = `{"v":1,"k":"shuffle","h":1,"m":1}`, `h` only for the
second half of a double chest (its own slots are 27–53; it goes back to 0 when the first half is gone, see "Is the other half
gone?"), `m` once it has shuffled (written once; for the hint). A record of a later version (higher `v`, unknown `k`) has no habit here and is kept
word for word; breaking, blowing up or replacing the chest clears it, a piston takes it along. If a cell has both records, the
P-Chest's wins: only an older version can have written it later. Whoever places one of our chests reads its name on the action
bar, and why it will keep still if it will (`sayPlaced`, `quiet.js`). Asleep beside 0.4.0–0.5.1 this version refuses to place the new
items (`refuseNewChest`: cancelled in `playerInteractWithBlock`, a line in the chat): the game would use them up for a plain chest.

### The chests that bite and shuffle (0.6; rules and reasons: docs/v0.6-DESIGN.md §1–§5)
- They run only while `guard.role()` is "working" (asked in `checkTrick()` and `tapChest()`). `checkTrick()`, once a second, keeps a
  chest in the Set `awake` while somebody is within 24 blocks (`CONFIG.awakeRange`) or it still has something to do (armed);
  `playTricks()` looks at those every second tick; at most one shuffle per look. 200 of them around three players: 1–2 ms per tick (E2E, `clock.js`).
- **A tap that opens nothing disturbs nobody** (`eyes.opensNothing`, asked first in `tapChest`): a spectator, a Visitor, or
  somebody who sneaks with something in the hand that isn't in `OPENS_SNEAKING` (habits.js). The script hears it, the game
  opens nothing. (A shovel is in that list for the sake of 1.21.100: on newer games such a tap counts as an opening, though
  nothing opens.)
- **The verdict on a tap** (`bite.tapped`, before-event, nothing in the world may change there), in this order: sneaking → opens;
  mouth full (`show.full`: until the snap, 11 ticks, or 12 of a lick) → stays shut; switched off, a block on the lid (a carpet will do; a thrown
  item doesn't count, nor does a chest), somebody else has it open → opens; it owes them an opening (`mood.lets`: since the snap, once, for 30 s)
  → opens; a bone → opens if it knows them with it (`mood.licked`, 2 minutes from the last time), else a lick; **else a bite, every time** (since 0.6.4: no peace,
  no chance, nothing saved; a hidden timer looks like a fault, `docs/v0.6-DESIGN.md` §2). Whichever half of a double chest is tapped (`biterAt`).
  **One press, one answer, wherever it slides** (`presses`, by player, kept for every chest and block): a button that stays down is heard again every 2 ticks; from its
  answer on 3 s at most, then it is a new one (`answered`: the time over the floor before it doesn't count). `shut` is the answer, undefined until the press has been over a chest: a press that comes from the floor, or from behind the seam of a double
  chest, bites like any other (`elsewhere`). Two have their answer before that, and it opens for them: the press that has just placed a chest (`placed`, from
  `afterEvents.playerPlaceBlock`) and one that began sneaking. The P-Book (operator) comes first.
- **The bite costs nothing**: `applyDamage(1, magic)` and the health set back in the same tick; none at ≤ 3 hearts or with
  golden ones, no food; the push goes at most 2 blocks, only from within 3.4 blocks and only onto ground that `roomBehind()` finds safe. Record, block and
  setting are asked again at the snap. Because Creative knows no jolt, everybody bitten also gets "Chomp!" as a title and one jerk of the picture
  (`startle`: `camerashake` run for the player, in every game mode and version, no line in the chat), and without a jolt the sound of being hurt, for them alone.
  The game keeps the times of a title for every later one, so 24 ticks after our word `word()` runs `title @s reset`: or other people's titles would be gone after a second.
  Each effect on its own (`all`): what the game refuses is logged (`bite at <key>: …`), and the others still come.
  Friends near enough to hear the snap read "Chomp!" on the action bar (`RULES.heard`), whether they see the chest or not; the hint in the chat stays the
  bitten one's and waits until they have closed what they have open.
- **A shuffler is armed** by a tap that opened it or its real other half (`shuffle.tapped`, in the before-event itself: a tick later
  the quickest have taken something out already), remembers its own 27 slots (opened again: the first memory stays; a sneaking tap
  disarms; so does a restart) and compares once, when nobody has it open and nobody within 16 blocks has looked at either half
  (`eyes.watched`) for 1.5 s. If it can't be told which chest the other half is (`null`), every shuffler beside the tapped block
  remembers, and none moves anything until it can. Swaps (`Container.swapItems`, whole stacks only) all in one tick, the rattle afterwards is theatre.
  Something always changes (`rearrange` never returns an empty list for a chest with something in it). The hint only for whoever
  had that very chest open, not one beside it: told when they have closed it, and only while shuffling is switched on.
- **"Has it open"** = `viewers` in main.js (also what makes P-Chests watch cursors) until the head has turned against the view it
  had 20 ticks after the tap, or 0.3 blocks walked, death, 12 blocks, 10 minutes (`eyes.js`). Where the game has
  `afterEvents.blockContainerClosed` (1.26.66.1 and 1.26.71.1 do, also in a world without experiments; 1.26.13.1 and 1.21.100.7
  don't) it is quicker: without it whoever closes and turns away within the first second has to move once more. An event in the very
  tick of a new tap belongs to the window before; a hint waits a second after closing (`READS_AFTER`), or the next window hides it.
  **Whoever taps a block, any block, has closed theirs** (`eyes.taps()`, first in the `playerInteractWithBlock` handler), also
  without having moved since (phone, controller) — but not within `RULES.held` = 10 ticks after the tap that opened it: the button
  is still down, or they click twice before the window is there. For as long an opening that began sneaking stays one
  (`viewer.sneaks`): Shift comes up before the button does. `eyes.tick()` (what is closed, hints) and `faces.tick()` run in every
  world, also when the last of these chests has just gone. Whoever is away (left, 12 blocks, 10 minutes) is only marked by `watchedChests()` (`viewer.gone`);
  `eyes.tick()` strikes them off, for they may have something left to read.
- **The picture**: an entity in the chest's cell, a little larger than the chest, `transient`, without a collision box; properties
  `act`, `facing`, `wide`; the default act draws nothing, because the first packet carries the defaults. At most 8 at a time, a bite
  always gets one. `faces.stop(key)` whenever the chest is opened, broken, moved or forgotten: never a picture over an open chest. A narrow one also ends when its chest turns
  out to have two halves (`faces.tick()`; for a tick after a chunk has returned a double chest reads as a single one).
- `prankchest:you` on the player = `{"v":1,"told":["bite"]}`: hints read; unknown fields are kept. (Up to 0.6.3 also `calm`, the peace after a bite: 0.6.4
  drops it.)

### Placement — engine does it
`items/prank_chest.json` has `"minecraft:block_placer": {"block": "minecraft:chest"}` and no `minecraft:icon`
(so it gets the vanilla chest's 3D icon). The engine places a real chest: correct facing, double-chest
pairing, sound, item consumption, and right-clicking an existing chest with the item opens it.
The script marks the chest:
1. `beforeEvents.playerInteractWithBlock` records, per player, `{tick, cells, kind}` — the clicked block and the cell next
   to the clicked face — when the held item is the prank item. (v0.4 also used `beforeEvents.itemUseOn`; Script API
   2.x removed it. `playerInteractWithBlock` also fires for GameTest simulated players when they use something in the hand on a
   block — placing: E2E `interact: 1`, a chest too — just not for bare hands, `interactWithBlock`.)
2. `afterEvents.playerPlaceBlock` (filtered to `minecraft:chest`): if the chest landed in one of those cells
   within 1 tick → consume that marker and `place()` it, for a P-Chest `registerChest()`. Fallbacks: the player still holds a prank item
   (creative / stack left) → register (`stats.placedByHeldItem`); or the player held exactly ONE prank item in the
   selected slot ≤ 2 ticks ago (`trackHeldPrankItems()` every tick, `lastPrankHeld`) and that slot is empty now → the
   last one was used up placing it (`stats.placedByLastItem`; E2E tests it with the marker switched off via
   `__internals.setMarkersEnabled(false)`). A normal chest placed on a stale prank entry unregisters it. Verified with
   a real client (iPad 1.26.66, 2026-11-28, v0.4): the before-events fire in the same tick as `playerPlaceBlock`.
3. `registerChest()` decides everything immediately — the engine pairs a new chest synchronously (verified:
   the container is already 54 slots inside `playerPlaceBlock`). 54 slots → we were placed second (`half` = 1):
   joined a registered prank chest → adopt its state; joined a normal chest → `baseline(…, 27)` marks the items in
   slots 0–26 (the existing chest's) SETTLED, i.e. protected. 27 slots → `half` = 0, empty state.

### Registry
One world dynamic property per prank chest: id `prankchest:chest|<dimId>|x|y|z`
(dimId is `minecraft:overworld` etc.), value v3
`{"v":3,"s":[[slot,id,[[n,due,c?],…],f?],…],"x":[[id,[[n,due,c?],…],exp,f|null,slot?],…],"z":size,"d":scheme,"t":seen,"h":half,"c":1}`
(`t` must stay last — `stripSeen`; slots serialized sorted). v1/v2 rows `[slot,id,n,due,f?]` (≤ v0.3.2) are still
read as one part; their limbo `l` is dropped.
Survives reloads. Settings in `prankchest:settings` (v2: only what differs from the defaults, see P-Book and settings).
v0.2's single `prankchest:registry` JSON is migrated once on load and deleted.

### Timer / downgrade (`reconcile()` in prank_logic.js) — rule decided by the user 2026-11-28
**Putting items in is the trigger**: put in + lain `delay` ticks → downgraded once; lying there → never again;
taken out and put back (same or another prank chest) → downgraded again after the delay; rearranging inside the
chest → not a new placement; items added to a stack → a timer of their own (the part that is done
already stays as it is, one that still waits goes at its own time).
Per chest state: `slots` (slot → `{id, f?, parts:[{n, due, c?}]}` — the stack's items grouped by when they were
put in; `due` absolute `system.currentTick` or `SETTLED` (-1); sum(parts.n) = stack amount), `transit`, `sz`,
`seen`, `d`.
- same item in the same slot (typeId + fingerprint `f`: tools `damage|name|ench` (+ `|#lorehash`); renamed
  stackables `n:name` (+ `|#lorehash`); plain stackables undefined — lore is hashed so states stay small;
  `sameKind` is strict; on the first reconcile after a scheme change `legacyFingerprint` (the v0.3.2 format)
  also matches, so running timers survive the upgrade) → keeps its parts. Shrinks → the newest items
  leave (pending with the latest due first, SETTLED last).
- items that left a slot this poll are a free budget (moves, splits, merges within one poll keep their state;
  exact-size claims first, then biggest pieces). Items that left the chest are **forgotten** — except `transit`:
  as far as the cursors of the chest's watchers *gained* such items this poll (mouse drag in the UI); transit is
  claimable only as far as those cursors *lost* items, trimmed to what they still hold (SETTLED dropped first),
  forgotten 600 ticks after a cursor last held it. Cursor deltas are per player (`cursorDeltas()`); if two
  watchers' cursors hold the same kind, that kind gets no transit (counts as left). No watchers → no transit.
  (Touch controls have no cursor; their moves are slot→slot.)
- new items (fresh stack, or the part of a grown stack not covered by the budget) → a pending part
  `due = now + delay`; if a pending part of that stack was started < `gap` = min(200, delay/2) ticks ago they join
  it and its due moves to now + delay (never early; a part is extended only while < delay old). ≤ 8 pending parts.
- downgrade pass 1: whole stack due → replaced in place (name/lore/compatible enchants/wear ratio, never more uses
  left), then SETTLED. Pass 2 (only on the chest's regular 20-tick poll and when no watcher's cursor holds
  anything): some items due → `downgradePart` moves them, downgraded, onto stacks they fit on, then the empty
  slots nearest to the source (not transit source slots) — all or nothing; no room → waits (with a full chest
  partial attempts back off for 200 ticks).
- `due - now > delay` is clamped (delay lowered with the admin command); scheme signature `d` → protection (below)
- container size change 27↔54: what is known moves by `sizeShift` slots (main.js: −27 if this chest was the second half and is a single
  one now, else 0); if nobody can say which half it was, it begins anew ("Double chests" below)
**Polling** (`tick()` in main.js): every chest once per 20 ticks by `phase` (hash of x/y/z mod 20); **every tick**
while it is *watched*: a player opened it or its other half (`beforeEvents.playerInteractWithBlock` on a chest —
fires for real clients; for GameTest simulated players only with something in the hand), stays within 12 blocks, ≤ 10 min — or any player is
within 6 blocks (`watchedChests()`). Only watchers' cursors count (`cursorInfo()`, per chest `cursorPrev`). On
watched non-regular ticks the double-chest partner is taken from the `partnerKey` cache (`null` = it has none; the row is looked at
only on regular polls, size changes and when that P-Chest has gone; where there was no telling, `unsure`, the extra ticks wait for the
next regular poll). `touchNeighbours()` passes the current watchers too (else a drag in progress
would be lost). Limits: an out-and-back processed by the server within one tick can't be seen; an *unwatched*
chest with a hopper in and a hopper out can net out within a 20-tick poll (inserted items may inherit state).
A state over 32000 UTF-8 bytes is `compact()`ed; if still too big it is not saved (warned once, no retry storm).
`system.currentTick` persists across restarts (verified), so timers keep running in real game time;
while a chunk is unloaded nothing is processed, and expired timers fire as soon as it loads.

### Double chests
Both halves expose the same 54-slot container with identical slot order, and **the half placed first owns
slots 0–26** (verified for all directions). The whole double chest is pranked if either half is a prank chest
(pre-existing items of a joined normal chest are protected by the baseline). If both halves are prank chests,
the smaller key runs the timers, first adopting the partner's state if the partner's `seen` is newer, then
mirrors the result to the partner (only when it differs). When any chest is broken/exploded/pushed away, also a normal one, our
chests beside it are processed 1 tick later (`touchNeighbours()`), so a quick break-and-rebuild can't hide the 54→27 change. The rule
behind all of this: a thing gets worse once for each time somebody put it into one of our chests, never if it lay there before; in
doubt rather once too little than twice.
- **Which block is the other half?** The game doesn't say. `otherHalf()` (blocks.js, since 0.6.2, rewritten in 0.6.3) looks at the
  row: neighbours that look the same way, have 54 slots and the same few things to read quickly about them (`brief()`: free slots,
  first item). Usually only one fits. Where more stand in a row they are pairs, counted from the end of that row. `null` = can't be
  told now: an odd row (a command has turned or cloned a chest), or it goes on where nothing is loaded, or for more than 32 blocks,
  both ways. Then nothing is guessed: a P-Chest with another P-Chest beside it waits and a P-Shuffler doesn't shuffle (the chest check:
  `unsure`); a P-Chest with only normal chests beside it goes on, for which of them its other half is makes no difference
  (`besideOurs()`). It never writes. (To 0.6.1: a barrier put into a free
  slot; a full chest has none, and in a before-event nothing may be written.) Checked against such a marker on real servers:
  `docs/v0.6-DESIGN.md` §10. Asking costs a walk along the row, so `besideOurs()` is asked first.
- **Is the other half gone?** (`otherHalfGone()`, 0.6.3) A P-Chest that was half of a double and reads 27 slots believes it at once
  only if somebody has seen a chest beside it go (`singleSince = LONG_SINGLE`: broken, blown up, pushed), else after a second of
  reading like that with everything beside it loaded. `pistonActivate` doesn't say what was moved: it counts only if nothing is left
  beside ours that could be the other half (`touchNeighbours(…, chest)`), and what went from behind or in front of ours never does;
  the mark goes as soon as it reads 54 again. See "one tick after a chunk has come back" in Verified facts: until 0.6.2 such a
  tick moved everything we knew by 27 slots, so things that had had their turn, or were promised to be safe, got worse again.
- **Which half is ours?** `half`: 1 = placed second; 0 = the first or a single one; `undefined` = nobody can say (saved
  without `h`, which older versions read the same way). 0.6.2 and before wrote 0 too easily (their second halves after the odd tick
  above), so since 0.6.3 the record of the first half of a double chest carries `"c":1` beside it, and `loadRegistry()` reads a 0 without
  it as `undefined`. Older versions don't mind the `c` and leave it out when they save, which is right: then it is doubtful again.
  - It becomes a double one: if somebody has just placed the one half or the other (`joined()` marks the one P-Chest that really is the
    new chest's other half; `registerChest()` itself), ours keeps slots 0–26 and what is new there gets its timers. If not, a command
    did it, or the game: it now and then takes a double chest over a chunk border apart and pairs it again later (mojira MCPE-176891).
    Then nobody can say which half is ours: `half` = undefined, and it **begins anew** (no slots, no transit, no `d`): whatever lies
    there now stays as it is, whatever comes later gets worse. One gap, since 0.5.1 at least: if the new half is a P-Chest whose record
    still says 54 (the double one it was before), no size has changed for it, and a younger record of that kind wins (`docs/HISTORY.md`, 0.6.4).
  - It becomes a single one: a second half moves by −27, the first one stays; if nobody can say, it begins anew.
  - The price: after such a rare event things that were put in less than the delay ago are spared. Guessing from what lies where
    (up to 0.6.2, and 0.6.3 until the day before its release) made things worse twice as soon as both halves held the same;
    `once.test.mjs` found that within a few random worlds. Don't bring it back.
  - Known: in the first three seconds after a world is opened (the scripts still look for another version) a half that is broken and
    built again isn't noticed.
  - A P-Shuffler remembers that it was a second half as long as a single chest that looks the same way stands beside it.

### Break / explosion — vanilla break, swap the drop
Breaking is NOT cancelled (tool durability, contents, creative behaviour all vanilla).
`beforeEvents.playerBreakBlock` (survival/adventure only) and `beforeEvents.explosion` add a *pending drop*
for the prank chest's position (not when `doTileDrops` is off); `afterEvents.entitySpawn` replaces the nearest
single `minecraft:chest` item entity spawned within 1.5 (break) / 2.5 (explosion) blocks — only once the block
is really gone — with one item of the chest's kind (name tag kept). A fallback scan runs 2 ticks later. `afterEvents.playerBreakBlock` / `afterEvents.blockExplode`
unregister. **Several chests in one explosion** (0.6): the game puts all destroyed chests, ours and normal ones, on ONE pile in the
cell of the first, after everything that was in them (1.21.100.7 … 1.26.71.1), so `blast` = all chest cells of that explosion and
`takeFromPile()` swaps as many as are ours out of the last chest stack that spawned there. (0.5.2 and before: a P-Chest further than
2.5 blocks from the pile dropped as a normal one.) Any other removal (/setblock, /fill, …) is caught by the poll (block no longer a chest).

### Pistons
Bedrock pistons push chests. `afterEvents.pistonActivate` moves the entries (and their saved state, `move()`)
to the destination immediately: push vector from the piston's `facing_direction` (2→+z, 3→−z, 4→+x, 5→−x;
vertical pistons inferred from the attached block next to the head), negated when retracting.
While the chest is a `minecraft:moving_block` (or its cell is the piston arm) the poll skips it — with a watcher
nearby the chest is checked every tick, and the arm replaces it *before* the after-event re-keys it (race seen on
1.26.66). A chest block found gone is unregistered only if it is still gone ≥ 3 ticks later (`goneSince`).
**A pushed chest never pairs** (1.21.100.7 … 1.26.71.1): half of a double pushed away → two single ones, both halves pushed along →
two single ones, also after closing the world; each has its own things in slots 0–26. When its neighbour is placed anew they
pair, and the pushed one is the first.

### v0.4 transform rules (decided by the user 2026-11-28) — supplement the ladders below
`targetsFor(id, table, isBlock)` → possible next ids (one picked at random in main.js `pick()`), `[]` = the stack
vanishes (`downgrade` returns null; partial: `writes: []`), `undefined` = never touched (not even tracked):
1. explicit table (`buildTable`, values are arrays): netherite ingot/scrap/block/tools/armor/horse+nautilus armor →
   [diamond X, golden X] at random; the ladders below; empty/water/lava/milk/powder-snow bucket → stick;
   `STONE_BLOCKS` → random log (`LOGS`); `WOOD_BLOCKS` (logs, wood, stems, hyphae, stripped, planks, bamboo block)
   → random dirt (`DIRTS`: dirt, coarse dirt, rooted dirt, podzol, mud, mycelium). **A new wood or stone of the game has to be added
   by hand**, or it falls to rule 3: the E2E test "startup" fails for a new tree and for a new worked stone that become grass
2. `isExempt`: spawn eggs, shulker boxes (contents kept), creature buckets (also mods' `*_bucket`), grass block,
   air, `prankchest:*`
3. any other block (`BlockTypes.get(id)`, mods too; `isBlockItem`: signs, banner, repeater, comparator; minus
   `NOT_BLOCKS` wheat/beetroot/nether wart) → grass block
4. anything else → vanishes (incl. elytra, totems, books, food, potions, bundles with their contents)
Ladder ends continue on the next placement: stone/deepslate/netherrack → log → dirt → grass; stick, brick,
leather, apple … vanish. `TRACKING_VERSION` 3 (every non-exempt item is tracked now) → after updating, untracked
items in existing chests are protected once (chests migrated from the v0.2 registry start with no `d` for the same
reason). On BDS 1.26.13.1: 229 explicit, 849 blocks → grass, 298 vanish, 115 exempt; on 1.26.71.1: 247, 971, 319, 118.
Perf: on extra (watched, non-regular) ticks `processChest` skips the reconcile when `quickSignature` (type+amount per
slot + watchers' cursors) is unchanged; transit `exp` is refreshed only every 300 ticks (no per-tick saves).

### Downgrade scheme (`downgrades.js`, decided by the user 2026-11-27)
Rules: every step is worse in value AND usefulness (never a converter — nothing turns into gold
from below); the item keeps its kind; each ladder ends in same-kind junk (no dirt); resources by
rarity, gear by quality (golden gear is never a target: "the gilding peels off"); no step may make an item worth
more in villager trades (emerald converter; e.g. raw copper is not turned into clay, which masons buy); gear never
gains remaining uses.
- ingots: netherite → diamond → gold → iron → copper → brick; netherite_scrap → diamond
- ores: ancient_debris → diamond → gold → iron → copper → coal ore → stone; deepslate the same → deepslate;
  nether_gold_ore → quartz_ore → netherrack
- raw: raw_gold → raw_iron → raw_copper; raw blocks the same (NOT → clay: masons buy clay balls for emeralds);
  blocks: netherite → diamond → gold → iron → copper → brick_block; nuggets gold → iron → copper
- emerald (+ore, deepslate ore, block) → lapis; golden food: enchanted_golden_apple → golden_apple → apple,
  golden_carrot → carrot, glistering_melon_slice → melon_slice
- tools (sword/pickaxe/axe/shovel/hoe/spear): netherite → diamond → iron → copper → stone → wooden → stick;
  golden pickaxe/axe/shovel/hoe → wooden, golden sword/spear → stick (a wooden one hits as hard and lasts longer)
- armor: netherite → diamond → iron → chainmail → copper → leather → leather (item); helmets skip chainmail
  (iron = chainmail helmet: 2 armor, 165 uses), chainmail_helmet → copper_helmet; golden → leather
- horse armor: netherite → diamond → golden → iron → copper → leather → leather (golden really is better than iron there)
- untouched: coal, redstone, quartz, amethyst, lapis, unique items (elytra, totem, trident, mace, bows, shield, books), other food
`buildTable(itemExists)` skips ladder items missing in the running game (copper gear < 1.21.11x, spears < 1.21.130);
`main.js` exposes the skipped list (`__internals.downgradeSkipped()`). `makeDowngraded` clamps the amount to the
target's `maxAmount` and keeps the wear ratio but never gives more uses left than the source had.
**Scheme signature** `d` (`schemeSignature(table)` = FNV hash of the downgradable ids) is saved with every chest
state. New chests start with the current one; when `st.d` differs (state from v0.3.1 or older, or a game update
added a tier), the next `reconcile()` marks untracked items SETTLED instead of starting timers, then stores the
current `d` — so updating never pranks what was already in a chest (incl. a protected joined normal chest).
`TRACKING_VERSION` (downgrades.js) is part of the signature: bump it when the way items are tracked changes
(v0.3.3: strict fingerprints for renamed stacks).
`serialize()` writes `d` before `t` (`stripSeen` needs `t` last).

### P-Book and settings (v0.5, decided by the user 2026-11-29)
- Settings: `settings.js` OPTIONS (`delay` duration 1 tick…24 h stored, 1 s…24 h in the UI/commands, presets 200/600/
  1000/2400/6000/12000/24000 ticks; `sound` bool, **default off** — the "item broke" sound `random.break` (vol 0.8,
  pitch 1.0) at the chest per downgrade pass, decided by the user 2026-11-29: everyone nearby hears it, so it would
  give the chest away; v0.4 always played `random.click`; `debug` hidden). main.js keeps one live `settings` object; stored in
  `prankchest:settings` as v2 `{"v":2,…diff from defaults…, …unknown keys kept…}`; v1 `{delay,debug}` read. Applies at once.
  0.6: `bite` and `shuffle`, 0.6.4: `worse` = the P-Chest (bool, on; `stays: true` = "Reset to defaults" leaves them alone, its window
  names only delay and sound). They have no commands. The book's buttons for all of them and for the sound go through `switchTo(id, on)`
  in main.js (it does nothing if somebody else has done it since that page was opened); the command, the script event and the reset set
  the sound directly.
- **P-Chests switched off** (0.6.4): a normal chest for everybody, but it goes on counting, and everything counts as if it had had its turn
  (`reconcile` option `off`, `settle()`), so that nothing gets worse twice, or unasked, once they are on again. Whoever switches them
  back on makes safe what lies in any P-Chest by then (taken out and put back it is new again, as always): `switchTo` settles every
  record and takes its `d` away, so the next look protects what it doesn't know either, also in a chunk that isn't loaded; all of it is
  saved in the same tick as the switch, or a world closed right then would remember only one of the two. The registry, the drops and the
  double chests don't care. An older version keeps the key it doesn't know and works as if they were on, with the same things safe (`two_versions.mjs`, chain S).
- Pages (0.6): main = the three chests, Tips, Settings (operators) and how many chests of each kind there are (operators);
  `openWorse` = the P-Chest's chapter (its switch, delay, how it works, what becomes what, never touched), the main page of 0.5; while
  P-Chests are off it says so first, and to operators what is safe afterwards (`settings.again`, also on the settings page), and leaves out the numbers;
  `openKind` = one page for each new chest (`KIND_PAGES` in guide_content.js); an operator also has the switch there. The names on
  buttons, titles and switches are the items' own lang keys (`KINDS[kind].name`). The title of the main page ends with the version.
- **Taking a chest out of the book** (0.6.2): in Creative, for everybody but visitors (`canTake`, asked again at the press; not
  while this copy sleeps), the first button of a chest's page adds one to the inventory (`addItem` goes from the first slot on: the first
  that is free or holds some with room left) and selects it. If the hotbar is full, it changes places with the book in the hand. There the recipe has a page of its own (`openRecipe`), elsewhere it is a line of the page. The main page says what to do:
  `book.pick` with the buttons, `book.craft` in Survival, `book.find` for whoever builds and has no button.
- Rights: `isAdmin(p)` = `playerPermissionLevel === Operator` or `commandPermissionLevel >= GameDirectors`. Operators see
  delay/settings buttons, counters, the chest check; everyone holding the book reads the rules. Rights are re-checked
  before every write (book.js).
- `prankchest:book`: given automatically once per world to the first operator who joins (`afterEvents.playerSpawn`
  initialSpawn + 40 ticks, later while this copy still checks for other versions, never from a sleeping one), else by
  `/prankchest:book [player]`. **As long as the automatic one is due, the next book that reaches an operator is that one**, whoever
  hands it over (`automatic` in `giveBook()`; world property `prankchest:book_given`, set only once the book is really in the
  inventory, and only by a working copy): nobody gets a second one for having asked by command first. keepOnDeath; full inventory
  → `pendingBooks`, retried every 40 ticks (the giver is told it's pending). The promise is kept on the player as well
  (`prankchest:book_waits`, until the book is in the inventory): `welcome()` takes it up again after a restart. Whoever was
  promised the automatic book gets one even if another operator was quicker.
  Not locked (the owner's "не выпадает" meant delivery, not dropping). Exempt from downgrades (`prankchest:*`).
- Non-operators read the rules without anything that helps them: How-it-works lines marked `admin` (the delay value,
  "a broken P-chest drops as a P-chest") are replaced/hidden (`HOW_PAGES` `admin`/`other`), tips marked `admin` hidden.
- Opening: `afterEvents.itemUse` (air / touch "Read" button) or tapping any non-chest block (`playerInteractWithBlock`,
  cancelled, `isFirstEvent`, 10-tick debounce). An operator tapping a chest → `inspectInfo()` + chest check (cancelled,
  the chest doesn't open); a non-operator tapping a chest → not cancelled, the chest opens, the book does nothing.
- Chest check (`inspectInfo(block, player)` → `whichChest` in book.js): with P-Chests and normal chests only, the lines of 0.5.
  As soon as a new kind is in it: the tapped half, then the other half (`prankchest.check.*`), below each why it keeps still
  (`whyQuiet` in quiet.js, the function the habits themselves ask), then what waits in the P-Chest. While P-Chests are off: which one it is, that they are switched off, and nothing about getting worse (then a
  P-Chest beside a normal one is told half by half, too). A P-Chomper as the other half: `check.other_bites` (it bites, whichever half is tapped; new in 0.6.4), or
  `check.other_bite` as before while something keeps it quiet.
- After an update the first operator reads once which version runs (`confirmVersion`, world property `prankchest:version`), and
  coming from below 0.6, or in a new world, also that there are two more chests (`prankchest.news.v06`).
- Forms (book.js): action forms use only title + body + buttons (no header/label/divider, so button indexes can't
  shift); `show()` retries while `UserBusy`; page-turn sound only for the reader. Text = RawMessage with RP lang keys;
  item names via `ItemStack.localizationKey` (`nameOf`); "what becomes what" lines come from the live table
  (`chainOf`/`sectionLines`), so they always match the rules: a line stops at a random choice whose items go different
  ways ("netherite → diamond or gold"; the diamond tier has its own root), and a unit test checks every arrow against
  the table. `show()` waits up to 60 s while `UserBusy` (chat still open after a command) and says once "close the chat". Icon paths verified against bedrock-samples
  (`textures/ui/mute` does NOT exist; `textures/items/barrier` doesn't either; `mute_on` is the crossed-out chat bubble), "what
  isn't touched" = `textures/ui/icon_lock`. Sound on and off are our own (`textures/prankchest/sound_on`, `sound_off`, 16x16): of the
  game's two loudspeakers the one with waves had stood for "off", and none is crossed out.
- Looks checked on the retail client (2026-12-12, fixes from the client-emulation run): **no colour codes in button
  labels** (light grey #C6C6C6, green while pressed: §7 grey was 1.36:1, §2 green 1.82:1) — `render_forms.mjs` fails the
  E2E run on one; the current delay preset = the check icon only. **Only pixel-font glyphs** (`BULLET` "∙" + a no-break space,
  `ARROW` "»" in guide_content.js; no "•", "→", "✔"): one other glyph turns the whole element into a thin fallback font — unit test
  on the lang files + render_forms on the rendered pages. `lines()` joins with "§r\n" (a colour code carries across a
  newline in a form body: the chest check's 2nd line came out green). Durations come from the lang files
  (`prankchest.time.s|min|h` = "%s", a no-break space, the unit; no space in Korean; `durationRaw` nests them): the game
  wrapped "delay: 50 / s". In Japanese and Chinese no-break spaces stand **only** there, after a bullet and after a step's
  number (unit test): the game breaks at spaces first (a lone "3." on a line) and cuts a longer run anywhere, with a hyphen
  inside Latin words ("P-⏎rank Chest"). (The French and German files also have them in their punctuation: « … », " :", " …".) Whatever is shown can be typed into the Custom… field: `UNIT_WORDS` (settings.js) knows the
  units of every language, the last number may go without one ("1h30"). Stats line uses commas ("·" looks like a minus
  in the pixel font). Material colours reach 3:1 on the sky-backed panel (#2A323A) with the colours the client really renders (unit
  test `RENDERED`; the panel is translucent, so over snow it is less): emerald is `§a` (§q was #13A045, green on the
  grass behind the panel); netherite §j 3.0:1 and lapis §t 3.5:1 are the lowest kept.
- Commands (`commands.js`, registered in `system.beforeEvents.startup`): `/prankchest:book [player]`, `:settings`,
  `:delay [Float] [enum prankchest:unit s|sec|m|min|h]`, `:sound [on|off]` (enum `prankchest:onoff`), `:status`,
  `:scan [radius]` — `GameDirectors`,
  `cheatsRequired: false`. Callbacks are read-only: writes/forms go through `system.run`; players get translated
  chat messages, the console gets the English `message`. Parameters and descriptions can't be redefined on `/reload` (restart instead;
  `run-filter.sh` says so).
  Verified on BDS 1.26.13.1: a `String` parameter can't take `30` (lexed as a number) or `1:30` (split at `:`), so the
  delay is a Float + unit; free-form text (`1:30`, `2m`, `1м30с`) only in the book's Custom… field (`parseDelay`).
  GameTest simulated players send `isFirstEvent: false` on every `playerInteractWithBlock` — a book tap counts as a new
  press when `isFirstEvent` or > 10 ticks since that player's previous book tap. Simulated players: playerPermissionLevel
  Member (1), commandPermissionLevel Any (0) and it is writable (tests set GameDirectors); `afterEvents.itemUse` fires for
  the plain custom item.

### Two versions in one world (v0.5.2, `versions.js`; design and reasons: docs/v0.5.2-DESIGN.md)
- Importing a new version keeps the old one, and both behavior packs can be on in a world: both scripts run, share the
  world properties, and ruin items together (0.4.0 + 0.5.1: iron sword → stick in 2 min, then gone). Only one copy may work.
- `guard` in main.js: `checking` (the first 3 s after the load) → `working` | `asleep`. Copies from 0.5.2 on say
  `prankchest:hello {"v","id"}`: the newest works. For 0.4.0–0.5.1 the newest talking copy leaves a mark (`probe`) in
  `prankchest:settings` and sends `prankchest:debug` with the value already set: an old copy rewrites the settings from
  memory, the mark is gone → this copy sleeps and the first operator per load gets a window (book.js `openTwoVersions`),
  only from `welcome()`, 40 ticks after their spawn. If the game closes it within a second (`SEEN_TICKS`) or the screen is
  busy for a minute, a chat line comes instead. It works only after two looks (at 10 and 60 ticks) without an answer.
- **Only a `working` copy changes what is in chests or writes world properties** (`saveState`, `saveSettings`,
  `forgetSaved`, the version, the book); while checking, changes wait in memory (`dirty`, `goneKeys`, `saveWaits`). Any
  new write must follow this rule.
- `prankchest:version` = the version whose "is running in this world" line an operator has read; another value (`"0"` = an
  older version was found here at the last load) or none (a new world, or one that 0.4.0 left without a trace) → the line is
  due (`confirmVersion`, from `welcome()`). Not a base for migrations: on a server where no operator has joined it is still
  the older one.

### Admin commands (cheats/operator)
`/prankchest:…` above (no cheats needed). `/scriptevent prankchest:delay <ticks>`, `prankchest:sound on|off`,
`/scriptevent prankchest:status`, `/scriptevent prankchest:scan [radius]` (chests
around the player, ours marked `PRANK`, `BITING` or `SHUFFLING`; from the server console it scans around every player). A player who isn't an
operator is ignored here too (another pack's `player.runCommand` gets past the game's own check; E2E V7).
The verbose log (every placement: tick, cells, held item, marker) has no switch since 0.6.3: CurseForge wants no debug commands in
a release file. Tests set `PC.settings.debug`; `/scriptevent prankchest:debug off` ends a log that 0.6.2 or older had switched on.
Play-server console: `BDS_CONTAINER=prankchest-play tests/e2e/bds-cmd.sh "<command>"`; `clear @a <item> -1 0`
counts a player's items without removing them.

## Verified facts (BDS 1.26.13.1 E2E, do not re-litigate)
- Block inventory: `block.getComponent("minecraft:inventory").container` (27 or 54 slots).
- Chest facing state: `minecraft:cardinal_direction`, value = direction the latch faces (vanilla placement faces the player).
- `Dimension.id` = `"minecraft:overworld"`.
- `beforeEvents.explosion.getImpactedBlocks()` works in 1.16.0.
- Piston `facing_direction`: 2→+z, 3→−z, 4→+x, 5→−x.
- Simulated players only work in a pack that imports `@minecraft/server-gametest` (hence the test build).
- A half of a double chest keeps reporting **54 slots** while the other half's chunk unloads during play (BDS 1.26.66.1
  and 1.26.70.3, chunk-border tests at x 1023|1024, z 1000).
- **One tick after a chunk has come back every double chest in it can read as two single ones** (measured 2026-12-28 on 1.21.100.7,
  1.26.13.1, 1.26.66.1 and 1.26.71.1): when it comes from the disk (100 ticks away are enough) and an entity is in it (an animal, an
  armor stand, a dropped item), the scripts mostly see it a tick before the game puts the doubles together: 27 slots each, everybody's
  own things in 0–26, also for doubles inside one chunk. A **second** half over the border of a chunk reads like that for as long as
  the other chunk isn't loaded, and one tick longer; the first half reads 54 all the while. When both are loaded they always agree. A
  chunk within about four chunks of a ticking area stays in memory and doesn't do it. So a size of 27 proves nothing for a second.
  Unit scenes: "whoever comes back from far away…"; E2E `kinds_tests.js`, "whoever comes back from far away…".
- **The game itself loses pairs** (mojira MCPE-176891, open: Windows, Xbox, phones): a double chest over a chunk border can come apart
  for good, contents kept, and pair again much later. Not reproduced on a server.
- `setPermutation` with another facing on a chest that stands there keeps its contents and its pair; `/clone` over chests can leave a
  half that reads 54 slots without a mate.
- **The half placed first has slots 0–26 also after a restart** (restart test of `run.sh`: eight pairs, every facing, either
  half first, over chunk borders). When it goes, the second one has its own things in 0–26, and with a new
  neighbour it is the first.
- **A placement refused with `ev.cancel` in `playerInteractWithBlock`** (bots on 1.21.100.7, 1.26.13.1 and 1.26.66.1,
  2026-12-22): no chest, nothing used up. The server sends the blocks again but nothing about the inventory, and it needn't:
  in the retail game (Android 1.26.71.1, filmed) a chest flashes up for a tenth of a second and is gone, and the hand is
  right again by itself, also with the last item and five taps in a row. Nothing has to be written back.
- **Another pack that cancels the same tap** (same three builds): a pack above ours → our handler isn't called at all; one
  below ours → ours runs first and sees `cancel: false`. So "nobody refused this tap" is only known a tick later.
- A dynamic property on a *player* survives leaving, a restart of the server and a higher version of the pack (same builds).
- **Importing a higher version keeps the old one beside it**, and a world stays on the version it has until somebody
  switches it (retail 1.26.71.1); a changed build with the same version is ignored. *Available* lists first the packs this
  world has used before, then the others in the order of their import: the new version is the last one, below an old
  "Prank Chest" (so every text says "with the highest number"). *Technical details* of two active packs with one uuid show
  the same version for both: only the name tells them apart. In a world both can be active: the behavior pack activated
  last is the upper one, with resource packs the *old* one stays on top (its texts win for the keys it has; texts and
  languages that only the new one has do show, also for a guest of a server that lists both). Two packs whose script
  *module* has the same uuid and version: BDS runs only one of them. Settings → Storage → Behavior packs / Resource packs →
  *Manage* shows the number of every stored version and deletes one; worlds that had it on open as before.
  Update order in every text: activate the new pack ("Add the pack anyway"), then remove the old one ("Just continue").
- **Realms** (the owner's Realm 26.71.1, retail Android 1.26.71.1, 2026-12-21/22, one run per case; how to test there:
  ADDON-PIPELINE §15): the add-on works, `/prankchest:` commands with cheats off too. The Realm's screens show only the
  newest version of a pack that the device has: with 0.5.1 on there and 0.5.2 on the device they say "Active packs (0)" and
  "No active behavior packs", and 0.5.1 works. Activating 0.5.2 in *Edit world* + *Save changes* replaces 0.5.1 by itself
  (chests, timers, settings stay; no window, the line once). *Save changes* with a hidden older version and nothing
  activated may really switch it off (a report, REALMS-14390): *Discard changes*. A world uploaded with both behavior packs
  on runs 0.5.2 alone but with the resource pack of 0.5.1 (`prankchest.time.s` on the screen); removing 0.5.2 and
  activating it again in one visit repairs it. Not settled: a world updated by our steps and then uploaded (a minute after
  the session before, the Realm still ran the old world; three minutes were enough in another case). *Restore* from a
  save switches *Shared packs* off.
- **The creative search matches the name in the game's language**: "P-Chest" finds the item only in an English game,
  "P-" in every one (retail 1.26.71.1, English and German; of the 29 vanilla languages only Danish and Norwegian have an
  item name with "p-", one pottery sherd each). So README and store page say: type **P-**.
- **A world loaded once without the add-on loses P-Chest items and P-Books**: in normal chests (every tested BDS build,
  `two_versions.mjs` C6) and in the inventory (retail 1.26.71.1, 2026-12-21); world properties and placed chests stay.
- `system.sendScriptEvent` reaches every script of the world, the sender too, with `sourceType` Server (like the server's
  console; a player's `/scriptevent` is Entity). A no-break space at the end of the message arrives.
- A language without a lang file in the pack shows the en_US texts (retail 1.26.71.1, Danish).
- Gmail refuses `.mcaddon` attachments ("executables and archives" policy) — share the release link instead; on iOS
  the import is Safari download → Files → Share → Minecraft (tapping the file only previews it).
- A pack depending on `@minecraft/server` 2.1.0 + `server-ui` 2.0.0 + `server-gametest` 1.0.0-beta loads and runs the
  whole E2E suite on BDS 1.26.13.1 and 1.26.66.1 (v0.5 migration, 2026-11-29).
- **Script-run commands bypass player rights:** `player.runCommand(...)` (and `dimension.runCommand`) from a script is
  held neither to that player's permission level nor to the cheats setting (BDS 1.26.13.1, 2026-11-30: a Member's
  `runCommand("prankchest:delay 5")` and, with cheats off, `runCommand("time set 1000")` both went through). So
  commands.js checks `isAdmin` itself for any player source (except NPC dialogue). A REAL player typing `/prankchest:…`
  with cheats off: the real-client bots on BDS, and the retail Android game in a local world (2026-12-12: the imported
  0.5.1 `.mcaddon`, a new creative world with cheats off — the host got the P-Book and the operator view, and
  `/prankchest:delay 30` typed in chat answered "[P-Chest] Delay: 30 s."). `tests/e2e/run.sh --nocheats` runs the tests
  tagged `{ nocheats: true }` (V1, V7) on a cheats-off server (shows the commands register and run there); a selection
  that matches no test fails. Likewise `op <name>` run by a script does not
  make a simulated player an Operator (its playerPermissionLevel stays Member): the E2E operators get
  `commandPermissionLevel = GameDirectors`, and isAdmin's `playerPermissionLevel === Operator` branch (a real host)
  is checked by the real-client bots (below) and by the retail game's local-world host (above).
- **Real-client bots** (`tests/e2e/run.sh --bots`, `tests/e2e/bot/`): bedrock-protocol clients (jsp-raknet patched to
  RakNet 11, `setup.sh`) join the cheats-off test BDS, get op-ed from the console (a REAL Operator), type commands
  (engine rights + cheats checks for real), get and answer the real server-ui forms, use items (book in the air,
  tap chests, place P-chests — through the marker), hear the item-break sound as broadcast, read the vanilla `/give` receipt (V10). With `run_kinds.mjs` 161/161 on BDS 1.26.13.1, 163/163 on 1.26.66.1, on 1.21.100.7 68/68 (2026-12-30, the new bite);
  `run.sh --bots` refuses BDS builds without a known bot protocol (1.26.70.x: bedrock-protocol 3.61.0 speaks up to 1.26.60)
  (V1–V9 of QUESTIONS.md). **`run_kinds.mjs`** (0.6, after `run_bots.mjs`; on 1.21.100.7 only this one): the chests that bite and
  shuffle, a "computer" and a "tablet" play at the same time; `hands.mjs` = a client with a body (look, tap a face, hold the
  button, sneak, click in a chest window). `ONLY=<part of a scene's name>` runs single scenes. Scene setting/looking: `scriptevent prankchest_test:bot {"id":N,"op":…}` → log
  `PRANK_BOT {"id":N,…}` (botHook in e2e_tests.js). Packet details: docs/ADDON-PIPELINE.md §13.
- **Retail client in the Android emulator** (2026-12-12, `tools/client-emu/`, ADDON-PIPELINE §15): Minecraft
  1.26.70.3 from Google Play (versionCode 972607003, auto-update off; since 2026-12-21 it is 1.26.71.1, 972607101) on AVD
  `PrankChest_API35` (API 35 Play image, arm64, `emulator-5570`, `-gpu software` = GLES 3.1 — Bedrock needs 3.1, `-gpu host` gives 3.0 on Apple Silicon)
  joins a BDS 1.26.70.3 scene over NetherNet through the emulator NAT (Add Server, Mac LAN IP, one-time "Trust and
  Join"), adb touches (a 145 ms stationary swipe — plain taps get lost) + screencap 2400×1080, macOS Vision OCR
  (pixel-font misreads: fuzzy matching). Both languages walked end to end (32 frames each, ~2.5 min), re-run
  independently. P-Chest and vanilla chest: inventory icons and placed block pixel-identical, only the tooltip name
  differs. Software rendering is deterministic for 3D crops; form frames differ by the world behind the translucent
  panel, the touch focus highlight and intermediate scroll positions. A scene restarted under a connected client →
  re-joins fail until the game is restarted (`am force-stop` / `am start -n com.mojang.minecraftpe/.MainActivity`).
  **v0.6.0 on 1.26.71.1 (2026-12-23):** the imported file by the tester's sheet with a finger, the book from cover to cover in
  English (`capture.py`, 43 frames, 31 screens) and Russian (35 frames; the walk then stopped at «Версия 0.6.0», which Vision reads
  as "Беромя 0.6.0": the last pages by hand, `capture.py` now goes by the digits too), five pages in the 16 other languages
  (`languages/shoot.py`). What was seen: `docs/v0.6-DESIGN.md` §10.
  The AVD, SDK and the owner's Google/Microsoft sign-ins live in the gitignored
  `docs/agents/tasks/2026-11-30-client-emulation/artifacts/local/` (paths baked into avd.sh/scene.sh).
- **Item names in vanilla command feedback come from the server:** BDS fills them into `/give` receipts etc. from its own
  English table, which has no add-on keys, and prints the `display_name` value as is (retail 1.26.70.3 on BDS 1.26.70.3:
  «Вы получили prankchest.item.prank_chest * 1», and «Вы получили Chest * 1» for a vanilla chest). So the item names'
  lang keys ARE the English names (`P-Chest`, `P-Book`; unit-tested, bot test V10 reads the receipt's parameters).
- **A client keeps a server's (or an imported) RP by uuid + version:** a changed RP with the SAME version is not
  downloaded again (retail 1.26.70.3: with RP 0.5.0 cached from an earlier build, the item read "P-Chest" in Russian on a
  server sending the fixed 0.5.0; with version 0.5.143 it read «P-сундук»). Any device that has seen a build keeps it
  until the version changes or the cached pack is deleted — bump the version for every build handed out; for local
  experiments `tools/client-emu/scene.sh start` gives the scene's packs 0.5.<n> derived from their content (any change →
  a new version; `SCENE_PACK_PATCH=<n>` pins it, `=keep` keeps the source versions).
- **Pixel font (retail 1.26.70.3 and 1.26.71.1, tested in chat):** stay pixel: ASCII, Latin-1 (incl. no-break space, «»,
  ·, º ª) except Ù Ò Ì, Cyrillic incl. Ukrainian, Polish, Turkish, Czech, Hungarian, Greek letters, "—", "–", "…", "×", "≤",
  "∙", "■", ’ “ ” „; switch the whole text element to a thin fallback font: "•", "→", "✔", "✓", "▪", "►", Romanian ș ț.
  Japanese, Korean and Chinese are drawn in that font by the game itself; ja_JP and zh_TW have glyph pages of their own
  (narrower kana), used only when the game runs in that language: look at those two in a game set to them.
- **Line wrap (retail 1.26.71.1):** U+00A0 doesn't break (vanilla lang uses it: "%s\u00a0%%"), and while it is drawn 4 pixels
  wide the game counts 9 for it where it looks for the end of a row (`rows()` in `languages.test.mjs`: 1290 photographed rows on 88 pages,
  all broken in the same places). The game breaks at spaces first; a run without spaces that fits a whole line but not the rest
  of this one moves to the next line; a longer run is cut in place at any character (also right before 。), with a hyphen
  added where neither side of the cut is CJK. A form line holds 25 full-width characters, ASCII counts half.
- **A chat line that reaches the client while its loading screen is still up is shown twice** (retail 1.26.71.1 joining a
  server, 2026-12-21: `say` from the console and the game's own "server is slow" line too; the next line once; in a local
  world once). So a doubled "You got the P-Book" right after joining isn't sent twice — the log's `books given 1` tells.
- **An own entity as a picture over a chest** (drafts of 0.6, retail Android 1.26.71.1, 2026-12-22): own geometry + the
  game's `textures/entity/chest/normal` by reference + an own texture draw correctly and cover the real chest. One-shot
  animations need `"loop": "hold_on_last_frame"`; `entity_emissive_alpha`: alpha 3 = full glow, 255 = normal light, 0,0,0,0 =
  no pixel; the pupil follows each viewer (`query.rotation_to_camera`); the lid opens with negative x. AddActor carries the
  property DEFAULTS, the real values follow in the same tick, so the default act draws nothing. With a 0×0 collision box a
  finger tap goes through to the chest. A texture set for Vibrant Visuals needs min engine 1.21.120.
- **A cancelled first tap on a chest** (same drafts): no lid, no window, an ender pearl in the hand isn't thrown (retail); a
  button held for 2 s sends about 10 taps, only the first with `isFirstEvent` (bots). After a tap that opened the chest a
  button still down is heard again 2, 4, 6 and 8 ticks later. A tap exactly on the seam of a double chest goes through to
  the block behind it (retail). `applyDamage` without an attacker adds no push; `applyKnockback` 0.9/0.3 moves a standing
  player 1.5–1.7 blocks.
- **A sneaking tap on a chest** opens it with an empty hand, an axe, a hoe, shears or a honeycomb, on 1.21.100.7 with a shovel
  too (bots with every item that isn't a block or a spawn egg, 1.21.100.7, 1.26.13.1, 1.26.66.1: `bot/research/sneak_all.mjs`;
  a sample in every bots run, `run_kinds.mjs`). With anything else nothing opens: a block, a torch or a water bucket is placed
  in front of it, a pickaxe, a sword, food or a bone does nothing. So never promise "sneak, and it opens". Spectators' taps
  reach `beforeEvents.playerInteractWithBlock` (no window follows).
- **A chest's touch box is taller than its picture** (about 0.95 blocks against 0.875; retail 1.26.71.1, 2026-12-23): to put
  a carpet on the lid while sneaking, a finger has to aim at the very upper edge or just above it; lower, the carpet lands on the
  ground in front. A carpet laid that way does keep a P-Chomper quiet.
- **Hurt without harm**: `applyDamage(1, {cause: magic})` and the old health set back in the same tick: the client tilts and
  flashes, the hearts never move (retail and bots). `contact`, `none`, `entityAttack` wear every worn piece of armour by one
  use a hit, `magic` and `override` none. With golden hearts half of one is lost; with half a heart left it kills.
- **`Dimension.getBlockFromRay` has three traps**: `maxDistance` is no distance but the number of blocks the ray may ENTER (one per
  side it crosses, at an angle about twice the length; all four server versions, 2026-12-29): use `blocksEntered(from, to) + 1`
  (habits.js). Until 0.6.3 we passed the rounded length, and the eye never looked out for whoever stood at an angle to the chest;
  and on a block's far side (East, Up, South) `faceLocation` is 0 instead of 1. And liquids, bubble columns and plants have no shape
  for it: with `includePassableBlocks: false` they are skipped, `includeLiquidBlocks: true` or not. Ask the cell itself too.
- **The touch layout "Pocket" shows a chest with as many columns as fit** (6 at 2400×1080, six rows in sight: of a double
  chest the first 36 slots), Classic has 9. Chat and action bar lines can't be seen while a container window is open; they
  are there right after it closes.
  `player.clientSystemInfo.platformType` follows the login field PlatformType: 0 Desktop, 1 Mobile, 2 Console (bots).
- **`Container.addItem` goes from the first slot on** (1.21.100.7, 1.26.71.1; 2026-12-29): the first empty slot takes all that is left, a
  stack of the same takes what it has room for. It does NOT look for existing stacks first: with room in the hotbar a new item lands
  there although 40 of its kind lie further down. The model (`tests/model/server.mjs`) does the same.
- `pistonActivate` names the cells of the blocks that move, not what stood there: in the event a cell is empty already or holds the arm.
- `Container.swapItems(a, b, sameContainer)` loses nothing (27/54 slots, full shulker box, enchanted/named items; 1.21.100.7:
  plain stacks); **`moveItem` onto an occupied slot destroys that item.** `blockContainerOpened/Closed` exist at run time
  from 1.26.30 even for a pack that declares 2.1.0.
- **The loot of a village or dungeon chest** comes at its first opening (or when it is broken), in a double chest over all 54 slots;
  before that scripts find it empty, and neither reading nor writing loses it (1.26.13.1, 1.26.71.1, 2026-12-23). Beside a
  P-Chest it therefore counts as just put in, not as "already there": known and left (design §8).
- **Experimental items:** on 1.21.100 copper gear exists only behind the Copper Age experiment — `new ItemStack(id)`
  works, but `ItemTypes.get(id)` is undefined and the item vanishes when put into a container. So `itemExists()` checks
  `ItemTypes.get` first (else iron tools/armor → copper → gone). BDS 1.21.100.7 smoke: iron sword → stone sword.

## Playtest from another device
`tools/playtest/start.sh` starts BDS (default 1.26.71.1 — must equal the client's version) with the real BP+RP
(mounted live from `src/`), creative flat world, cheats (`ALLOW_CHEATS=false` to test `/prankchest:` without them),
everyone operator (`DEFAULT_PLAYER_PERMISSION_LEVEL=member` for the P-Book member view), online-mode on,
`texturepack-required`. Changing those env vars recreates the container (its log starts over).
BDS ≥ 1.26.5x only accepts the **NetherNet** transport (HTTP signaling on TCP 19132 + UDP); behind Docker's NAT
`server-udp-ports=<host LAN IP>:19132:19132` is required, and both 19132/tcp and 19132/udp are published.
RakNet is rejected by current clients. Clients: Play → Servers → Add Server → host IP, port 19132.

## Testing
- `npm test` — unit tests of the state machine (moves, splits, merges, swaps, 27↔54 shifts, baseline, serialization)
  and of the downgrade scheme (expected ladders, nothing into gold from below, no cycles/dirt, missing tiers skipped).
  `scenes.test.mjs`: short scenes with the real `main.js` in the stand-in for the game, the world closed and opened again in
  between (the promised P-Book, the numbers of the chest check): the place for a fault that takes a restart to see, or a chunk
  that comes back from the disk (`goAway`, `comeBack` in `tests/model/server.mjs`: every double chest reads as two single ones for
  one tick, as in the game).
  `rows.test.mjs`: 1500 random rows of double chests, parts of them not loaded: `otherHalf()` names the right block, or says that
  nobody can tell; and it has to know wherever a row's end or a chest that holds something else is in sight.
  `same_as_released.test.mjs`: the scripts of 0.5.2 (`RELEASED`, from its tag; what differs since is listed at its top) and these live through the
  same 40 random worlds in a stand-in for the game (`tests/model/`), and everything they do there must be the same, line for
  line (5 s): P-Chests don't change while other kinds are built around them. Where they are meant to, say so there. It is a
  model: a comparison, no proof of what the engine does. `kinds_life.test.mjs`: 24 random worlds with all kinds; it found that a
  second half goes on believing so when its first half is replaced at once (`joined()`). In every other world the game says when a
  chest is closed (`blockContainerClosed`), in the others it doesn't, as before 1.26.6x. It knows who may be bitten, licked, told a
  hint, and which chest may shuffle; three taps in ten come from the same spot without a turn of the head, as on a phone (tests
  that turn the player round between two taps had missed what goes wrong without it). It also reads what the scripts write into
  the log: an error there ends the world. More worlds: `WORLDS=400`, for all three (`all.mjs release` does so). What it found
  that no other test had: with the last P-Shuffler broken nobody noticed any more who closes what, and a hint was lost.
  `once.test.mjs`: 60 random worlds, six chests in a row over the border of a chunk, and everything that can part and pair them:
  players, commands, the game itself, chunks that go and come back, restarts. The test keeps its own books on every single thing and
  knows one rule: worse once for each time somebody put it in, never otherwise (sparing is allowed only after what nobody can
  tell apart), also while an operator switches P-Chests off and on. 0.5.2 and 0.6.2 break it in 185 of 200 worlds. Whoever touches
  `processChest`, `joined`, `touchNeighbours`, `registerChest`, `otherHalfGone`, `switchTo` or `settle`: run all three with
  `WORLDS=400` (some faults showed only after world 40). Not more than about 500 worlds of `once` in one process: every load of the
  scripts stays in memory, and it gets slower and slower.
  `languages.test.mjs` counts the rows of the chests' three pages in every language as the game breaks them: 16 at most, else nothing
  of the switch below them shows on a phone (at 16 a thin strip, at 14 its label, at 13 all of it; the P-Chest's has 13 at most, switched off,
  in German and French).
- `tests/e2e/run.sh` (Docker) — full suite with simulated players incl. a server restart, double chests across a chunk
  border, the v0.5 settings/commands/P-Book checks, and the **scripted player** ("player V1"…"V9", "V11"–"V15" = QUESTIONS.md
  checklist). A run fails on a failed check, on a script error in the server's log (also while the tests play: so scripts don't
  swallow exceptions with `debug`), and when a bot program ends before its time. book.js's form classes are swapped (`useFormClasses`) for recording fakes that also feed a real server-ui
  builder, chat is captured by wrapping `Player.prototype.sendMessage`; `tests/e2e/render_forms.mjs` turns the recorded
  forms into `forms-<language>.md` beside the log, every language (RP + BDS vanilla lang; a missing key or a missing value fails the run);
  `--smoke` for builds older than 1.21.120 (no world-level simulated
  players), e.g. `BDS_VERSION=1.21.100.7 tests/e2e/run.sh --smoke` (the minimum game version).
  `BDS_VERSION=1.26.66.1 tests/e2e/run.sh` for other builds; `tests/e2e/run-filter.sh "name,…"` for a subset on a server that
  `run.sh --keep` has left running; `E2E_ONLY="name,…" tests/e2e/run.sh` = only these from the start, without the restart test.
  The tests of the 0.6 chests are in `scripts/kinds_tests.js` (records, drops, pistons) and `scripts/habits_tests.js` (bite,
  eye, picture, shuffle), both in an area of their own (z 32–63); `{ smoke: true }` = needs no player, runs in the oldest game too. Recipes are tried with a crafter block (it follows the recipes of the crafting table). `clock.js` is loaded
  before main.js and times its ticks. Pushes are counted by wrapping `Player.prototype.applyKnockback`: whoever rides or flies
  hardly moves anyway, so "they stayed where they were" proves nothing. `structures/pc/box.mcstructure` (made by `make_box.mjs`) = a chest of things no command
  can make: filled bundles, written books, maps, locked items.
- `node tests/e2e/two_versions.mjs [BDS …] [--only=ABCDEFS | --trial=<tag>]` — this source, the real 0.6.3, 0.5.2, 0.5.1 and 0.4.0 (from their tags) and a
  stand-in for a later version together in one world, both orders, with and without cheats; the control case that the
  test sees the defect (two old versions); D = never both on, as the README describes the update (0.4.0, then this one;
  back to 0.5.1 and again to this one), and an operator who joins while the check still runs; E = with 0.5.2, which sleeps beside
  this one, and alone in the world in between (the new chests' records stay as they are); F = the same with 0.6.3; S = P-Chests switched
  off, across a restart, a game with 0.6.3 and one without any Prank Chest, and on again. The first load after 0.5.1
  is a check of "player V1" in run.sh. Before every release, on every supported build. `--trial=<tag of the build on trial>` (now `v0.6.2-beta`): only a world of
  that trial build, taken over by this source (4 min): before the next trial build goes to somebody who has had one.
- **After every change: `node tests/e2e/all.mjs`** (16 runs, a good 15 min) — the full suite on 1.26.71.1 and 1.26.13.1, cheats
  off on three builds, bots on three, smoke, `two_versions.mjs` on 1.26.71.1. **Before a release: `node tests/e2e/all.mjs
  release`** (39 runs, an hour and more, depending on what else the computer does) — also the full suite on 1.26.66.1,
  `two_versions.mjs` on 1.26.66.1, 1.26.13.1 and 1.21.100.7, and 400 random worlds. Other words pick runs by their names. Side by side, `SERVERS=<n>` at a time (4), each on a server of its
  own (`E2E_RUN=<name>`: container `prankchest-bds-<name>`, port, build, a copy of `.data-<build>`); what stays is
  `.build/run-<name>.txt` and `.build/run-<name>/` (log, `server.log`, pages, test pack). One `all.mjs` at a time on this Mac
  (`/tmp/bedrock-locks/prankchest-all`), and no ordinary `run.sh` of the same build beside it.
- **A simulated player who is left standing about spoils later tests**: chests that wait until nobody looks waited for one from
  another test 12 blocks away (three checks failed in the full suite only, 2026-12-23). The tests of the new chests begin with
  `dropSims()`. They also outlive a run that was cut off and the `/reload` of the next one: `setupWorld()` removes them.
- **A simulated player can use what is in its hand only every ten ticks**: before that `useItemInSlotOnBlock` returns false, and no
  event comes. A test of two quick taps passed without its second tap. `tap()` in `habits_tests.js` throws when the scripts heard
  nothing, or saw them standing instead of sneaking; quick taps are played by the bots.
- **A check that something waits passes for every other reason to wait as well** (review 2026-12-23): "it doesn't shuffle while
  the window is open" had only shown that it doesn't while somebody looks at it. Such a check looks away first (`lookAway`) and
  asks in the same breath whether the window counts as open. After writing one: break the rule in a copy and see it fail.
- **Coming back from far away** (`kinds_tests.js`, "whoever comes back from far away finds every double chest as they left it",
  also in the oldest game): 80 double chests in each of three places that a ticking area lets go and fetches again, one for each of
  the 20 ticks in which the once-a-second look of a P-Chest can fall, with an armor stand in every chunk: without an entity there the
  one tick in which they read as single ones never comes, and the test would prove nothing. 0.6.2 fails it on every server.
- **The bots** (`run.sh --bots`) play in a world that is Creative by itself (`enable_beta_apis.py --creative` writes `GameType`
  into its `level.dat`; `gamemode=` in server.properties only counts for a world that is still to be made). A bot that plays
  Survival is told so. What a bot has to do like the game, or later checks fail for no reason: take note of `mob_equipment` for
  itself (that is how `selectedSlotIndex` set by a script arrives), put away what is at the cursor before it closes a window
  (otherwise the server refuses every later click), close a window before it opens the next one (otherwise none opens). Waits
  are for an event, with a limit, not for a time: on a busy computer a window took more than half a second.
- `/reload` cannot pick up a newly *added* script file — restart the server after adding one.
- Never edit `tests/e2e/run.sh` (or `tools/playtest/start.sh`) while it is running: bash reads the script as it goes, so
  the run breaks near its end (the results are still in `tests/e2e/.build/e2e-<version>.log`).
- `tools/client-emu/` — the retail game in the Android emulator walks the P-Book in both languages, places a P-Chest
  next to a vanilla chest and opens the chest check (before a release / after a game update; needs the owner's
  signed-in AVD and the BDS of exactly the client's version; one session at a time — emulator-5570, port 19155).
  Commands: `tools/client-emu/CAPTURE.md`; checks: `audit.py`, `selftest.sh`; no approved goldens yet.
  After any change of texts: `tools/client-emu/languages/` shows the pages as finished text in all languages, one after
  the other (a test-only pack, `SCENE_VIEWER=1 scene.sh start`), and photographs them, some three seconds a page (73 pages in 0.6.4).
  Those are finished texts, whatever packs the world has. After a correction of a released line also walk the book in
  `SCENE_OLD_RP=<release tag> scene.sh start`: a world after the usual update, where the old resource pack's texts win.
Still manual (`QUESTIONS.md`): sounds and their loudness, Vibrant Visuals, a mouse and a gamepad on a real client, the
iPad/PS5/Windows layouts. (The crafting table was looked at on retail Android on 2026-12-23: both 0.6 recipes stand in it.)

## Deleted (do not re-add)
- v0.1 entity/custom-block files (`blocks/`, `entities/`, `loot_tables/`, RP entity/animation/model/render files)
- RP textures at the game's own paths/`item_texture.json` (v0.2): they overrode the vanilla chest textures for every chest.
  Never again a file at a path that the game uses, or a `minecraft:icon`
- BP `texts/` (item names live in the RP)

## Migration (v0.2 → v0.3)
The v0.2 registry is migrated automatically once the new version is active in the world and the old one removed.
v0.1.x → v0.3: `/kill @e[type=prankchest:prank_chest]` first (old entity chests).

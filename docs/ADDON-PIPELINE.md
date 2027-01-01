# Bedrock add-on development & test pipeline (reusable playbook)

Distilled from building **Prank Chest** (v0.1 → v0.5.1, 2026-11/12). Everything here was learned the hard way and
verified on real Bedrock Dedicated Server (BDS) builds; the referenced files in this repo are meant to be copied
into the next add-on and adapted. Written for both people and AI coding agents.
The same text is the `bedrock-addon-pipeline` skill's `references/pipeline.md` (§19: which copy is canonical).

Contents
1. Principles
2. Repository layout and pack conventions
3. Script API: choosing a version, 1.x → 2.x, verified API facts
4. Code architecture patterns
5. UI: lang keys, RawMessage, server-ui forms
6. Slash commands, rights, cheats
7. Settings and persistence
8. The test pyramid (what proves what)
9. Unit tests and static checks
10. Headless BDS end-to-end tests (Docker)
11. Simulated players (GameTest) — what they can and can't do
12. The scripted player: recording forms, chat, rendering pages
13. Real-client bots (bedrock-protocol)
14. LAN playtest server for real devices
15. Real rendering client (Android emulator + retail game)
16. The final human check (beta tester)
17. Multi-agent workflows that paid off
18. Build, versioning, release, store
19. Git and project hygiene
20. Gotchas (the long list)
21. Checklists: new add-on, new feature, release

---

## 1. Principles

- **Verify, never assume.** v0.1 and v0.2 of Prank Chest were written "blind" and never worked in game. From v0.3
  on, every claim about the engine was checked on a headless BDS before relying on it. Record each verified fact
  in the project's `CLAUDE.md` ("Verified facts — do not re-litigate").
- **Logic in pure modules, the engine at the edges.** Anything that can be a pure function (state machines,
  tables, parsing, page content) lives in a module with **no Minecraft imports** and gets unit tests. The event
  layer is thin.
- **Automate everything a machine can check; leave humans only what needs eyes and ears** (looks, sounds, feel).
- **Design doc before a feature** when the owner has decisions to make (`docs/vX.Y-DESIGN.md`): options, a
  recommendation, the arguments against, and explicit owner decisions recorded in the doc.
- **Stage 0: spike what the design relies on.** A feature that rests on unverified engine or client behaviour first
  gets a throwaway pack and a short spike on BDS — anything visual or touch also the rendering client (§15) or 20
  minutes on the owner's device. Give every risk a named fallback (Prank Chest v0.5: is a local world's host an
  Operator without cheats? Fallback: a `/prankchest:claim` command). The design is final only after that.
- **A visual add-on gets looked at early and often:** the rendering-client walk (§15) at every milestone, not only
  before a release. In Prank Chest it came last and still found seven defects no headless layer could see.
- **Diagnose before changing code:** when someone reports a failure, run the add-on's diagnostic commands (§6) on the
  server first. Prank Chest's one "it doesn't work" report was the tester holding the vanilla trapped chest.
- **The owner decides product rules**; record each decision with its date in CLAUDE.md / the design doc.
- **Keep CLAUDE.md in sync with every code change** (architecture, file map, verified facts, test commands).

## 2. Repository layout and pack conventions

```
src/behavior_pack/        manifest.json, pack_icon.png, items/, recipes/, scripts/; entities/ for a picture of your own (§4)
src/resource_pack/        manifest.json, pack_icon.png, texts/{languages.json, en_US, en_GB, ru_RU, …}.lang; for a picture
                          entity/, models/entity/, animations/, animation_controllers/, render_controllers/,
                          textures/<ns>/
tests/unit/               node:test unit tests (pure modules, lang files, item JSON)
tests/e2e/                headless BDS + GameTest + bots (see §10–13)
tools/build-mcaddon.sh    → dist/<Name>-v<version>.mcaddon (BP + RP), with a version guard
tools/playtest/           LAN BDS for phones/tablets (Docker)
store/curseforge/         store page texts, images rendered from HTML, upload checklist
docs/                     design docs, release notes, this playbook
CLAUDE.md                 the project's living context for AI agents
QUESTIONS.md              in-game checklist + owner decisions
```

Pack conventions that worked:
- **Keep the BP uuid forever** — world data (dynamic properties) is tied to it. Bump `version` instead.
- **A changed build needs a higher version.** The same version is refused on import as a duplicate (devices that
  already have it keep the old content) → the build script refuses to build changed sources under an
  already-released version (`tools/build-mcaddon.sh`). But a higher version does NOT replace the old one either (retail
  Android 26.70, verified 2026-12-18): both stay installed and an existing world keeps the version it names until it
  is switched by hand — the update steps are in §15 (beta-flow rehearsal) and §16 (also: the version in the pack
  descriptions).
- Every place that carries the version must agree: BP header + modules, RP header + modules, BP→RP dependency,
  `main.js` `VERSION`, `package.json`, the packs' names ("Prank Chest 0.5.2": the world's pack list shows only the icon
  and the name) and descriptions. The build script checks it.
- **A names-only RP** is fine and useful when the add-on reuses vanilla looks (Prank Chest until 0.5.2: lang files for item
  names and all UI texts, no textures). If your item must look exactly like a vanilla item, give it **no
  `minecraft:icon`** (it inherits the vanilla look via `block_placer`). **Never put a file at a vanilla texture path**
  (v0.2 did and repainted every chest in every world); your own textures go under your namespace
  (`textures/blocks/<ns>/…`).
- A BP item can show a **vanilla atlas icon** without any RP texture: `"minecraft:icon": {"textures": {"default":
  "book_written"}}` (keys from vanilla `item_texture.json`).
- `menu_category: {"category": "none"}` hides an item from the creative inventory. Caveat: on item
  `format_version` < 1.21.120 that also breaks `/give` (MCPE-177866) — give such items from the script.
- `minecraft:interact_button` takes a **lang key** (vanilla `action.interact.read` = «Читать» exists already).
- `min_engine_version` = the oldest game you smoke-test on.
- `pack_icon.png` the same in BP and RP; no watermark.
- `metadata` in both manifests: authors, license, url (store pages look for them) and **`"product_type": "addon"`**. By
  Minecraft's help pages and the wiki, a resource pack with neither this nor the `pbr` capability counts as a texture pack that
  isn't made for Vibrant Visuals, and the game switches them off in every world that has it. We haven't seen it ourselves, and
  Microsoft's manifest reference lists the field but says it shouldn't change how a pack works in the game: what it does to
  Vibrant Visuals is known only from the wiki. **Achievements:** Mojang calls it intended that since 26.50 packs from outside
  the Marketplace switch them off with this mark too (MCPE-242529: "considered an exploit"). Retail Android 26.71.1 didn't do
  it (2026-12-23): in a new survival world without cheats our pack with the mark brought no "Achievements disabled" on the page
  before *Create*, no dialog, and no word in the world's settings, also after opening it again; our version without the mark
  brought it at once. Promise players nothing: "don't count on achievements" is right either way. **Guests:** with the mark a
  server announces the resource pack to everyone who joins as an add-on's (`resource_packs_info`: `has_addons` and `addon_pack`
  true; the same pack without the mark: both false; asked by a bot on BDS 1.26.66.1 with `texturepack-required=false`,
  2026-12-24), and the game has words of its own for those: "This world has required Resource Packs from Add-Ons applied to it".
  So a guest should get the names and pictures even where the world doesn't insist on packs; what a real client then shows we
  haven't seen.

**Own textures, geometry and entities work; own blocks are unverified territory.** Prank Chest ships an entity with its own
model, texture and animations since 0.6 (a picture over a vanilla chest: "A picture over a vanilla block" in §4), looked at on the retail
Android client. A custom block it never shipped: v0.1 tried one plus an entity, written blind, and its fixes were never
confirmed in game. So:
- Spike anything visual first in a throwaway pack (stage 0, §1). BP JSON errors show in the content log and the E2E report fails
  on load errors (v0.1's block `format_version` 1.21.40 was rejected: "Unexpected version for the loaded data").
  Resource-pack visuals (textures, geometry, UV, icons — v0.1's entity rendered semi-transparent, its block icon showed
  oak planks) only show on a client: walk them on the rendering client (§15).
- Don't emulate a vanilla block with an entity (v0.1: 6+ critical bugs — container UI, animations, sounds,
  explosions), and don't cancel a vanilla action to re-implement it (v0.2: placement, opening, facing and drops all
  broke). Prefer engine-native behaviour (`block_placer`, the vanilla break) with a thin script layer. Trade-off: a
  vanilla block keeps its vanilla UI title (scripts can't rename block entities: the window still says "Chest").
- Names: `minecraft:display_name` with a key that reads as the English name (§5); v0.2's `item.<ns>:<id>.name` key
  showed raw. Verify a custom block's name on BDS and on the client.
- To withdraw a broken RP from devices, ship a fixed pack under the same uuid with a higher version, and say how to get
  rid of the old one: it stays installed, and on in every world that has it, until somebody removes it there and deletes
  it in the game's Settings → Storage (§15).

**Recipes and the creative inventory**
- Check a recipe pattern against the vanilla recipes: v0.1's "8 planks + redstone in the centre" was the note block's.
- Use item tags (`{"tag": "minecraft:planks"}`), `"tags": ["crafting_table"]` and an `unlock` list (Prank Chest:
  format 1.20.10) so the recipe shows in the recipe book. The crafting UI itself stays a manual check.
- `menu_category: {"category": "items", "group": "itemGroup.name.chest"}` puts the item next to that vanilla group;
  the creative search finds it by its translated name only: "P-Chest" finds nothing in a German game (retail 1.26.71.1).
  Once the names are translated, tell players a part that is the same in every language ("type P-"), and check the vanilla
  lang files for other items that have it.

## 3. Script API: choosing a version, 1.x → 2.x, verified API facts

**Choose the highest stable `@minecraft/server` that the oldest target game supports.** Mapping we verified
(Nov 2026): Windows 1.26.13 → stable ≤ 2.6.0 / server-ui ≤ 2.0.0; iPad 1.26.66 → 2.11.0 / 2.3.0; `2.1.0` needs
game 1.21.100. Check `npm view @minecraft/server versions` and the typings' doc comments.
Re-check the devices' versions before each feature — they auto-update (the Windows Store package 1.26.1301.0 = game
1.26.13; the title screen shows "v26.70" for 1.26.70.x). **What the ceiling rules out** (server ≤ 2.6.0, server-ui
2.0.0): DDUI (data-driven UI) forms, images inside forms other than button icons, pack settings
(`world.getPackSettings`: API 2.8.0 / game 1.26.30+). Researched 2026-11-29, not verified in game: JSON-UI reskins of
`server_form.json` break with game updates and clash with other add-ons; font glyph images clash between packs; a
vanilla written book is text-only (256 characters a page, readable by anyone); "How to Play" pages are visible to all.

Install the exact typings as devDependencies (`--save-exact`) and typecheck plain JS with `tsc` (`checkJs`,
`noEmit`, `tsconfig.json` lists the scripts). `tsc` catches renamed/removed APIs, but NOT code reached through
`any` casts (components cast to any, players stored in Maps) — audit those by hand (an audit workflow, §17).

1.x → 2.x breaking changes we hit:
- `world.beforeEvents.itemUseOn` / `afterEvents.itemUseOn` are gone → use `beforeEvents.playerInteractWithBlock`
  (fields `block, blockFace, itemStack, player, isFirstEvent, cancel`).
- `world.afterEvents.worldInitialize` is gone → `world.afterEvents.worldLoad`; component/command registries moved
  to `system.beforeEvents.startup` (fires in early execution).
- **Early execution:** in 2.x the module is evaluated before the world exists. Subscribing to events,
  `system.run/runInterval/runTimeout` are allowed; world reads (dynamic properties, `ItemStack` constructor,
  `BlockTypes.get`) are not. → start everything from `worldLoad`, and make `init()` **fail closed**: probe
  `world.getDynamicPropertyIds()` in a try; if it throws, don't set `ready` (never start with an empty registry or
  default settings that would later overwrite saved ones). A tick loop that calls `init()` must return while not
  ready.
- `isValid()` → `isValid` (property). `GameMode.creative` → `GameMode.Creative` (all enum members PascalCase).
- New and useful in 2.x: `player.playerPermissionLevel` (Visitor 0, Member 1, Operator 2, Custom 3),
  `player.commandPermissionLevel` (writable), custom slash commands (`CustomCommandRegistry`, §6),
  `ItemStack.localizationKey` (the game's own lang key for an item name), server-ui 2.0 header/label/divider.

Verified engine facts worth knowing (BDS 1.26.13.1 / 1.26.66.1 / 1.26.70.3):
- Block inventory: `block.getComponent("minecraft:inventory").container` (chest 27 / double 54 slots).
- Both halves of a double chest expose the same 54-slot container; the half placed first owns slots 0–26.
- A half keeps reporting 54 slots while the other half's chunk unloads during play (1.26.66.1, 1.26.70.3).
- **For one tick after a chunk has come back from the disk its double chests can read as two single ones** (measured 2026-12-28 on
  1.21.100.7, 1.26.13.1, 1.26.66.1, 1.26.71.1; 100 ticks away are enough): if an entity is in the chunk (an animal, an armor stand,
  a dropped item), scripts mostly see it a tick before the game puts the doubles together: 27 slots each, everybody's own things in
  0–26, also with both halves in one chunk. A **second** half over the border of a chunk reads like that for as long as the other
  chunk isn't loaded, and one tick longer; the first half reads 54 all the while → the general rule in §20.
- **Which chest is the other half** no API tells. Chests beside each other that look the same way can only be pairs, so count from the
  end of the row: 1.25 million answers compared with a marker put into one half and looked for through the other, on four servers, 0
  wrong, whatever players, explosions, pistons and loading chunks do (first idea: Codex). Compare a few things first that both halves
  must have in common (slots, free slots, first item): then mostly one neighbour is left, a chest left over by `/clone` (54 slots, no
  mate) is never taken for one, and one turned by `setPermutation` (keeps contents *and* pair) hardly ever (190 of 155,677 answers, while
  both hold the same things). No telling (odd row, an end that isn't loaded) → wait, never guess.
- `system.currentTick` persists across server restarts.
- The engine pairs a new chest synchronously (54 slots already in `playerPlaceBlock`).
- Piston `facing_direction`: 2→+z, 3→−z, 4→+x, 5→−x; a pushed block is `minecraft:moving_block` meanwhile.
- **A chest that a piston has pushed never pairs** (1.21.100.7 to 1.26.71.1, also after closing the world): half of a double
  chest pushed away, or both halves pushed along, are two single ones, each with its own things in slots 0–26. A chest placed
  beside a pushed one pairs with it, as the second half. `pistonActivate` doesn't say what has moved, only from which cells: by then
  they are empty or hold the arm, so a machine that pushes sand beside a double chest looks like one that takes its other half away.
  It names the attached blocks far one first: with several
  records to move, take all of them up before putting any down.
- `beforeEvents.explosion.getImpactedBlocks()` works. **An explosion drops everything that was in the chests first, each at its
  chest, and then all chests it destroyed as ONE stack in the cell of the first**, in the same tick (1.21.100.7, 1.26.13.1,
  1.26.71.1). Whoever swaps drops for a custom item has to look for that pile, not beside each chest.
- Dynamic property strings ≤ 32767 UTF-8 bytes — measure, compact, refuse to save above a limit (warn once).
- **Experimental items:** on 1.21.100 copper gear exists only behind an experiment — `new ItemStack(id)`
  succeeds but the item vanishes when stored. `ItemTypes.get(id)` is undefined for those → use it to decide whether
  an item exists in the running game.
- `world.afterEvents.itemUse` fires for a plain custom item (no use components needed).
- **Whose slots in a double chest** stay as they are after a restart, whichever half was placed first and across a chunk
  border; without the first half the second has its own things in 0–26, and with a new neighbour it is the first.
- A dynamic property on a *player* is still there after leaving, a restart and a higher pack version (bots, 1.21.100.7 to
  1.26.66.1).

**Taps** (`beforeEvents.playerInteractWithBlock`; 1.21.100.7, 1.26.13.1, 1.26.66.1 with bots, retail 1.26.71.1; December 2026):
- A cancelled tap on a chest: no lid, no window, nothing in the hand is used (an ender pearl isn't thrown). A cancelled
  *placement*: no block, nothing used up, and the server sends the blocks again, but not the inventory. It needn't: in the
  retail game (Android 1.26.71.1, filmed) the block flashes up for a tenth of a second and is gone, and the hand is right again
  by itself, also with the last item and five taps in a row. Nothing has to be written back.
- **Several packs**: if a pack above ours cancels, our handler isn't called at all. If one below ours cancels, ours ran before
  it and saw `cancel: false`. So "let through" never proves that the block's window opened.
- A button held down comes again and again (about 10 taps in 2 s), only the first with `isFirstEvent`; also 2, 4, 6 and 8
  ticks after the tap that opened a window. Give one press one verdict, also when it has slid over to the next block by then.
  The verdict comes from the first block that has one to give: a finger that comes in from the floor, or that hit the seam of a double
  chest (there the game reports the block behind), hasn't been answered yet. Two exceptions, both "no answer": the press that has
  just placed the block (`afterEvents.playerPlaceBlock`), and one that began sneaking. And let a press end by itself after a few
  seconds without an event: some device may never send `isFirstEvent`, and its quick taps would melt into one press without an end.
- **Whoever taps has closed the window they had**, whatever block they tap, also if neither head nor feet have moved since:
  usual with a phone or a controller. "Has anybody got it open?" has to leave out the one who taps. But not in the first ten
  ticks after the tap that opened it: a second click arrives before the window does.
- **Shift comes up before the button does.** In a press that began sneaking the later events come standing. Whatever depends on
  sneaking has to keep the answer of the first one for those ten ticks.
- **Sneaking, on a chest**: an empty hand, an axe, a hoe, shears or a honeycomb opens it, on 1.21.100 a shovel too (bots with
  every item that isn't a block or a spawn egg, three versions; `tests/e2e/bot/research/sneak_all.mjs`, run it again after a big
  update); with anything else nothing opens: a block, a torch or a water bucket is placed in front of it, a pickaxe, a sword,
  food or a bone does nothing. Never promise "sneak, and it opens".
- Spectators' taps arrive too (no window follows). A tap exactly on the seam of a double chest goes to the block behind.
- `blockContainerOpened/Closed` exist from 1.26.30 on, also for a pack that declares 2.1.0, without experiments (1.26.66.1,
  1.26.71.1; not on 1.26.13.1 and 1.21.100.7: subscribe only if it is there, keep the way without it, test both). The closing event
  doesn't come in time after a death or a disconnect.
- `getGameMode()` of somebody without a mode of their own ("fallback" in the protocol) says what the world is (1.21.100.7, 1.26.13.1,
  1.26.66.1), although the typings only promise it "if specified".

**Hurting, looking, moving items** (same builds):
- `applyDamage(1, {cause: magic})` and the old health set back in the same tick: the picture tilts and flashes, the hearts
  never move. `contact`, `none`, `entityAttack` wear every piece of armour, `magic` and `override` don't. With half a heart
  left it kills; golden hearts lose half of one. No push comes with it; `applyKnockback` 0.9/0.3 moves a standing player 1.5
  to 1.7 blocks (and may do nothing in some worlds, MCPE-182886). It costs no food (20 in a row, 1.26.71.1). **In Creative
  `applyDamage` does nothing at all**, and Creative is where most people try an add-on first.
- **What can be felt in every game mode** (2026-12-30; the packet arrived at real clients on 1.21.100.7, 1.26.13.1 and 1.26.66.1 with cheats
  off, seen in the retail game 1.26.71.1): `player.runCommand("camerashake add @s 0.7 0.25 rotational")` jerks the picture once (0.3
  is hardly noticed, 1.5 too much) and leaves no line in the chat; `player.camera.addShake` needs API 2.10.0. `setTitle` with short times for a word in the
  middle of the screen; a *subtitle* leaves an empty box where the title would be. **The times of a title stay for every later one, whoever sends it**
  (retail 1.26.71.1: a plain `/title` is on the screen for 6.5 s, after our word with 0/12/6 for 1.3 s): once the word is gone, `player.runCommand("title @s reset")`
  gives the game's own times back, exactly; `title @s times 10 70 20`, which the manuals name as the usual ones, gives 4 s instead of 6.5. A line above the hotbar (`setActionBar`) is
  overlooked in the excitement. Each such call in its own `try`: if the game refuses one, the others should still come.
- **A chest opens under another chest**, but not under a full block. Walls of chests are the usual thing: a rule "a block on the lid
  keeps it shut" switches a feature off for nearly every chest in one.
- `Dimension.getBlockFromRay`: **`maxDistance` is no distance, it is the number of blocks the ray may enter**, one for every side it
  crosses (231 of 231 random rays on 1.26.71.1; the same on 1.21.100.7, 1.26.13.1, 1.26.66.1). Straight ahead that is the distance,
  at an angle up to nearly twice as much. So give it |Δx| + |Δy| + |Δz| of the two cells plus one, not the rounded-up length: with
  that our eye never looked out for more than half of the places around it, and nobody missed it for three versions, because every test stood
  straight in front. **Test looks and rays from all around** (a grid of places, `tests/e2e/scripts/habits_tests.js` "from every
  side"), and let the model count as the game does. On a block's East, Up and South side `faceLocation` is 0 instead of 1. Liquids, bubble columns and plants have no shape for it: with
  `includePassableBlocks: false` they are skipped, `includeLiquidBlocks: true` or not. Over water that means "no floor", over a
  lift (soul sand under water) it means a floor of soul sand. Ask the cell itself too (`getBlock`).
- **`Container.addItem` goes from the first slot on:** the first empty slot takes all that is left, a stack of the same what it has room
  for (1.21.100.7, 1.26.71.1). It doesn't look for stacks of the same first, as one would think, and our model of the server did until a
  reviewer doubted it. Whoever hands something to a player and wants it in the hand looks where it went, and has an answer for a full
  hotbar: most players who build have one.
- `Container.swapItems` loses nothing (enchanted, named, full shulker boxes and bundles); **`moveItem` onto an occupied slot
  destroys that item**. Reading the `container` of a *bundle* that a player has seen crashes BDS 1.26.13.1 and 1.26.66.1.

## 4. Code architecture patterns

- `main.js` = events, registry, persistence, engine glue. Pure modules: e.g. `prank_logic.js` (state machine),
  `downgrades.js` (rules/tables), `settings.js` (options, storage format, parsing), `guide_content.js` (page model).
  The form layer (`book.js`) gets everything through a `ctx` object (no import of main.js → no cycles).
- **Read-only contexts:** before-events and custom-command callbacks can't write. Set `ev.cancel`, record into JS
  Maps, and defer every write / `form.show` / `addItem` / `setDynamicProperty` with `system.run`.
- **Markers + safety nets** for engine-driven actions: e.g. record "this player is using item X on this spot" in a
  before-event, match it in the after-event within 1 tick; add a fallback for the cases the marker can't see
  (still holding the item; "held exactly one a moment ago, slot empty now" = used up). Test each path separately
  (a test-only switch that disables the marker).
- **Spread per-object polling** over the poll interval (hash of coordinates mod N); poll every tick only while a
  player watches; skip work when a cheap signature is unchanged.
- **Version the persisted state** (`{"v":3,…}`), keep readers for old versions, migrate once, and protect what was
  stored before an update (a scheme signature: when it changes, untracked items are marked as safe once).
- **Blocks the add-on tracks** (P-chests; cameras and monitors next):
  - one world dynamic property per object, id `<ns>:<kind>|<dimension.id>|x|y|z` (`dimension.id` =
    `minecraft:overworld`), value = versioned JSON — not one big JSON (v0.2's single property capped out at ~160);
  - catch every removal path: player break (`beforeEvents.playerBreakBlock` for survival/adventure + the after-event),
    explosions (`beforeEvents.explosion` `getImpactedBlocks()` + `afterEvents.blockExplode`), pistons
    (`afterEvents.pistonActivate`: re-key at once, push vector from `facing_direction`, negated on retract; skip the
    cell while it is `minecraft:moving_block` or the piston arm — on 1.26.66 the arm replaced the block before the
    after-event), everything else (`/setblock`, `/fill`) by the poll;
  - unregister only if the block is still gone ≥ 3 ticks later; an unloaded chunk means skip, never "gone"; `/clone`
    and structures copy the block without its registration;
  - an item that places a vanilla block (`block_placer`) drops the vanilla item when broken: don't cancel the break,
    swap the drop in `afterEvents.entitySpawn` (the nearest such item entity within 1.5 blocks for a break, 2.5 for an
    explosion, only once the block is really gone, a fallback scan 2 ticks later, nothing when `doTileDrops` is off).
- **Items that open a UI** (the P-Book; a portable viewer next):
  - use in the air and the touch interact button fire `world.afterEvents.itemUse`; tapping a block with the item fires
    `beforeEvents.playerInteractWithBlock` instead (never `itemUse`) → handle both, and cancel the block interaction or
    the block's own UI opens / something gets placed;
  - a tap is a new press only if `isFirstEvent` or ≥ 10 ticks since that player's last tap (held taps repeat; simulated
    players always send `isFirstEvent: false`); more about presses, and why one has to end by itself: "Taps" above;
  - decide per block and per right level whether the item takes over (Prank Chest: an operator tapping a chest gets the
    chest check; anyone else's tap opens the chest and the book reveals nothing), and tell testers to put the item away
    before normal interactions;
  - delivery: on `afterEvents.playerSpawn` with `initialSpawn`, 40 ticks later; `keepOnDeath`; a full inventory →
    pending, retried every 40 ticks; the "given" world flag only once it is really in the inventory; what the chat has promised
    ("comes as soon as there is room") is kept in a property of the player, or it is forgotten when the world is closed first;
  - ask what an ambiguous wish means: «не выпадает» meant "always delivered", not `lockMode`.
- **Two versions of the add-on in one world: put the guard into the FIRST release.** The game keeps an old version
  switched on beside the new one and says nothing (§15); both scripts run, share the dynamic properties and not their
  memory. Copy Prank Chest's `versions.js` (pure, `versions.test.mjs`), its wiring in `main.js`, and
  `tests/e2e/two_versions.mjs` (real releases side by side on BDS). How it works:
  - at `worldLoad` every copy sends `/scriptevent <ns>:hello {"v","id"}` with `system.sendScriptEvent` (heard by every
    pack's script; accept it only from `ScriptEventSource.Server`, a player can type one). The newest works, the others
    sleep; the same version twice: the lower id works. Each answers a hello it hasn't met;
  - until it knows (the first 3 s after the load) a copy is "checking": it reads and reacts, but **only a "working" copy
    writes world properties** or changes blocks and items. Put the test into the one function that writes (`saveState`),
    not into its callers: a chest placed or pushed by a piston in those seconds went round a check in the callers;
  - releases without the handshake can't be told to stop, so the NEW one sleeps and the old one goes on as before. To
    find one, make it write something it always writes: Prank Chest puts a mark into the stored settings and sends the
    old debug command with the value it has; an old copy saves its settings from memory and the mark is gone. "Old one
    here" needs two answers in a row, "nobody here" two looks without an answer (10 and 60 ticks after the load), and a
    copy starts to work only after the last look: found later, both would have worked for a while. Everything is
    restored as it was;
  - tell the first operator who joins with a form (what is wrong, which pack to remove, where to tap), two seconds after
    their spawn and never to a loading screen (it comes once). Think who else may know: here nobody else gets it on
    joining (it would give the prank away), only the console gets a line, and an operator who uses a command of the
    sleeping copy. A "Version" page in the settings says which version is running;
  - a window that promises something for the next load ("the chat will say that version x is running") needs a note for
    it: a sleeping copy writes "an old one was here" under a key the old versions don't know. Without it the line came
    only in the first world, not where the new version had run before. And don't try to tell an updated world from a new
    one: an old release may have left nothing behind (nobody had used it yet). Say the version once per world, always;
  - test with a timer that runs over the load, something placed in the first tick, and a mutation (take the guard out:
    the test must fail);
  - what a later version must never change (event ids, fields, the mark) stands in the source as KEEP FOREVER.
- **A picture over a vanilla block** (an own entity that covers a chest, so that the block can "do" something; retail Android
  1.26.71.1, BDS 1.21.100.7 to 1.26.66.1; working example: Prank Chest `entities/face.json`, `scripts/face.js`, `tools/face/`):
  - own geometry with the game's texture by reference (`textures/entity/chest/normal`; never copy it) plus an own one on top;
    a hair bigger than the block, and it covers it completely. For a double chest a second, wide one in the middle;
  - collision box 0×0: taps and tools go through to the block, hoppers work, the window opens under it. But nobody can build
    in that cell while it stands there: remove it after the show and look for left-over ones after a load;
  - `AddActor` carries the *defaults* of the properties, the real values follow in the same tick: the default must draw nothing;
  - a one-shot animation needs `"loop": "hold_on_last_frame"`, or its last frame jumps back; a chest's lid opens with negative x;
  - glow with `entity_emissive_alpha`: alpha 3 = full glow, 255 = normal light, 0 with black = no pixel. An eye that follows
    each viewer: `query.rotation_to_camera`. A texture set for Vibrant Visuals needs min engine 1.21.120;
  - `is_summonable: true` or the script can't spawn it. Entity format 1.21.40 or later for `minecraft:transient` (never
    saved with the world), but below 1.26.10 while you need `pushable` (not read from there on).
- **Small pictures that fly, land and hop** (own entities that look like dropped things; a throwaway draft, seen on the retail
  Android game and BDS 1.26.71.1 on 2026-12-29; not tried on 1.21.100, on other devices or with two people):
  - `minecraft:physics` with gravity and collision, a small collision box, `transient` and a timer that removes it are enough:
    `applyImpulse` throws it, it lands, `isOnGround` tells the script when to let it hop again. No movement component needed;
  - it wears the game's own items by path: `texture_meshes` in the geometry (`textures/items/diamond`, material
    `entity_alphatest`) draws the thick, turning thing one knows from dropped items, with a shadow. A synced int property picks
    shape and texture through arrays in the render controller. Nothing of the game is copied;
  - how a push ends, measured tick by tick: along `v * 0.91` a tick (the first tick from the floor `v * 0.546`), down
    `(v - 0.08) * 0.98`; a thing that lies there already falls with 0.0784, so take that off the push. Add it up for n ticks and
    solve for the push: a hop over 2 blocks then lands within a hundredth of a block of its target. **A thing pushed in the tick in
    which it was made brakes to `v * 0.546` as well, also in mid-air, but its fall begins at 0** (2026-12-30): without that it came
    down 0.5 to 2 blocks short of a place 6 blocks away, with it 0.1 to 0.3;
  - throw them where the player looks: a phone shows hardly more than 35 degrees to each side. The first draft scattered them all
    round the chest, and most of the show took place outside the picture;
  - to let it fly *into* a block, switch the collision off by an event two ticks after the push: without collision it keeps the
    friction of the moment, on the floor it would stick;
  - a client shows it some ticks late. Whatever answers its arrival (a lid that shuts, a line) waits about 3 ticks more, or the
    thing vanishes in mid-air;
  - 14 at once were no trouble for the emulator. The pick-up sound (`random.pop`) makes everybody near believe that somebody
    got something; `bubble.pop` doesn't.
- **A thing that goes exactly where the script wants it** (own entity without gravity and collision; measured 2026-12-30 on BDS 1.21.100.7,
  1.26.13.1, 1.26.66.1 and 1.26.71.1 with the same result): every tick `clearVelocity()` and `applyImpulse(step + 0.7 * (where it should be −
  where it is))`. It stays on its plan to the hundredth, round corners and up steps, at 0.3 and 0.45 blocks a tick. `teleport` every tick is just as
  exact, and in the retail game both look equally smooth. **To follow somebody, walk along their own footsteps** (a list of where they stood on the
  floor): where they have gone the way is free, however the place is built; no path-finding, no getting stuck at doors and corners.
  - what notices such a body: 0.3 blocks above the floor only tripwire, fire and a sculk sensor it passes through; at 0.02 above it presses every
    pressure plate, breaks tripwire, lights redstone ore, and an end portal takes it. A boat pulls it in (look for `minecraft:riding`), a minecart doesn't;
  - after a throw it slides 0.15 to 0.4 blocks on; `clearVelocity()` when `isOnGround` stops it;
  - `entityHitEntity` and `projectileHitEntity` come for an own entity that refuses all damage: hits can be answered without health;
  - **a flat picture on it (a box without thickness) vanishes from the side**: a thin thing that must be seen needs real boxes;
  - the retail camera's picture is 66.5 degrees high on a phone: somebody who looks straight ahead doesn't see what lies on the floor nearer than 2.5 blocks.
- **How far a sound is heard** (measured 2026-12-30, retail 1.26.71.1 on BDS 1.26.71.1, the game's own sound recorded): one of
  volume 0.8, played by `dimension.playSound` or `/playsound`, is there at 15.5 blocks (about a fifth as loud as at 2) and gone at
  16.5: a sharp end, no fading out. `/playsound` answers "The sound is too far away to be heard" from there on. So a caption for
  everybody who hears it goes to everybody within 16 blocks. (Volumes above 1 are said to reach further, 16 blocks each: not measured.)
- Expose internals for the E2E build only: `export const __internals = {…}`; never used by the game.

## 5. UI: lang keys, RawMessage, server-ui forms

- **All UI text in RP lang files**, referenced by key from scripts as RawMessage:
  `{translate: key, with: {rawtext: [...]}}`, `{rawtext: [...]}`, `{text}`. Item names via
  `{translate: new ItemStack(id).localizationKey}` — the game translates them for the reader.
- Lang rules (all unit-tested): every key in every language; same number of `%s`; **no value starts or ends with a
  space** (Bedrock may trim — put spaces in `{text}` parts instead); en_GB has the British spelling ("Behaviour
  packs" is what that game says); check project naming
  rules (e.g. Russian «P-сундук», never «сундук-ловушка» — that is the vanilla Trapped Chest).
- **Check every planned name against the game before naming:** grep the name and each of its words in the vanilla
  lang of the BDS cache (`tests/e2e/.data-<v>/resource_packs/vanilla/texts/{en_US,ru_RU}.lang`) and unit-test that no
  add-on value equals a vanilla one. For security cameras 1.26.70.3 already has Camera «Камера» (`item.camera.name`,
  `tile.camera.name`), Tripod Camera «Камера со штативом», Observer «Наблюдатель» (also the spectator game mode),
  Spectator Mode «Режим наблюдателя», Spyglass «Подзорная труба». Give items a distinctive prefix (P-Chest /
  «P-сундук»); the owner picks the names; tester instructions say exactly which item to take.
- **More languages** (Prank Chest 0.5.2: 19 files). The game has 29 language codes (`languages.json` of the vanilla
  RP); a player whose language the RP lacks sees en_US (retail 1.26.71.1, Danish). Regional files are separate texts,
  not copies (es_ES/es_MX, pt_BR/pt_PT, fr_FR/fr_CA, zh_CN/zh_TW: other words for the same buttons). What kept them good:
  - the game's own words come first: per language a list from its lang files (chest, book, Behavior packs, Activate,
    Remove, "Just continue" …), and a unit test that the item names and the quoted buttons are exactly those. Take the words from
    the client: the newer screens have texts of their own (`resource_packs/oreui/texts` in the APK, keys `hbui.…`), and the same
    button can have another name there than in the vanilla files. An editor who had only those called the right word wrong (taking
    a pack out of a world is "Excluir" on the Brazilian button; the vanilla file has "Desativar", and "Remover" in the warning);
  - "%s" values come in the English order in every language (no "%1$s" reordering was relied on): reword instead;
  - put number and unit together in the lang file ("%s\u00a0s", Korean "%s초" without a space), not in the script, and
    take the marks the game itself uses: half-width ": ? ( )" in Japanese and Korean, full-width in Simplified Chinese;
  - a field that parses typed text takes every language's own words ("1 хв 30 с", "1分30秒", French "1h30"), and its
    examples are the ones people of that language type;
  - tests: same keys, same order, same %s, colour codes and commands; only letters the pixel font has; NFC. How long a
    label may be no test knows: about 28 characters fit a button, or 14 full-width ones (ASCII counts half);
    `render_forms.mjs` prints the longest. So every page is looked at on the rendering client. One session is
    enough for that, without switching the game's language (except for ja_JP and zh_TW, see "How the game breaks
    lines"): a small test pack shows the pages as finished text (made from
    the forms the scripted player recorded plus the lang files), one after the other by `/scriptevent`, and a script
    photographs them (26 pages in 16 languages: about 15 minutes; wait until the window stands still, it slides in) —
    Prank Chest `tools/client-emu/languages/`;
  - pixel font, tested on retail: the Polish, Turkish, Ukrainian, Czech, Hungarian, Greek, German, French, Spanish and
    Portuguese letters and ’ “ ” „ – are there; Ù Ò Ì and Romanian ș ț are not. Japanese, Korean and Chinese always
    use the thin font, the game's own texts too;
  - one translator per group of languages plus an independent editor who sees the game's word list; say openly that no
    native speaker has checked them, and where to send corrections;
  - then a reader who gets the translation alone and says what each line tells a player; somebody else compares that with the
    original. Two such readers saw that a French "Another bite right away?" can be taken for a complaint, and the switch named
    after it for the cure. The translator and two readers who had the English at hand had let it through. Whoever compares needs
    to know what the code does, too: a line shortened from "while nobody nearby looks" to "while nobody looks" passed as good
    enough, and was untrue (somebody further away may well be looking).
    Ask the reader for every line: what happens, when, **to whom** (one player or everybody), does it mean this one or all of
    them, and what does a word like "something" take in? Texts that the owner had approved and several people had let through
    still had: "no bites for 20 minutes" (for whom? it spares only whoever tapped), "if something lies on top" (a thrown item as
    well? only a block counts), a Korean "for a while none of them bites" (that promised peace to everybody), a Chinese "whichever
    side it is put, it gets worse" (the chest?). **A line that stands alone needs its subject:** in Russian and Ukrainian
    "while a hopper touches it, does nothing" reads as if the hopper did nothing, in Indonesian as an order to keep still;
  - such a reader mustn't know the answer. An agent that starts inside the project gets its CLAUDE.md, and with it the notes on what
    the lines are meant to say: take a kind of agent that doesn't load it (`Explore`) and hand it nothing but a file with the
    lines. To choose between wordings, give every reader all of them in another order, and don't say which one is in the game;
  - then the other way round: somebody who has the code looks for a case in which each sentence is untrue. Decide case by case
    (exact wording that helps nobody stays out, and is written down), and expect that sometimes the code is the one to change:
    "for another 2 min" was rounded up, with 61 seconds to go. Time that is left is a promise: round it down. He needs the code itself:
    a summary of the rules written from the texts repeats their mistakes. "What you put in gets one step worse" had passed every
    comparison with such a summary, while food, bows and elytras simply vanish;
  - read what is out already once in this way too. Seven translations of Prank Chest 0.5.2 said that nothing happens far from
    **you**, or that it goes on as soon as **you** come back; the English says "far away (chunk not loaded)". With a second player
    near the chest the seven are untrue. Look for every "you" that the original doesn't have;
  - English needs a native ear like the others: "you get no bites" is what an angler says ("you won't be bitten").
- Bedrock formatting codes in text: material colours `§j` netherite, `§s` diamond, `§p` gold, `§i` iron, `§n`
  copper, `§q` emerald, `§t` lapis, `§h` quartz, `§m` redstone; `§a` green, `§c` red, `§7` grey, `§r` reset.
  Material codes render **differently from their documented hex** — some brighter (`§t` #21497B → #577BFE, `§j`
  #443A3B → #8F727D), some darker (`§i` #CECACA → #A9B3B7, `§h` #E3D4D1 → #D8CBB8) — so judge contrast only on real
  screenshots. Measured on retail 1.26.70.3 against the form panel over the sky (#2A323A): `§j` 3.0:1, `§t` 3.5,
  `§n` 3.75, `§q` 3.8, `§c` 4.1, `§7` 5.6, `§i` 6.1, gold 7.8, diamond 9.2, `§a` 9.9 (renders #54FF54). The panel is
  translucent (#171C11 over grass, lighter over snow), so these are best cases.
  A material code is not automatically a good colour: `§q` (emerald) renders #13A045, which read as the grass behind
  the panel, so Prank Chest uses `§a` for emerald. Use only codes measured on a real client that reach ≥ 3:1 on
  #2A323A (a unit test fails on an unmeasured code); over snow the panel is lighter (netherite `§j` ≈ 2.7:1). Keep a
  form page to about six short lines for tablets.
- **Colour codes carry across "\n" inside one form body**: «§aThis is a P-chest.\nNothing is waiting.» renders both
  lines green. Join lines with "§r\n" (Prank Chest's `lines()`).
- **Never put colour codes in button labels.** Buttons are light grey (#C6C6C6, text #4C4C4C = 5:1) and turn green
  while pressed; `§7` grey on a button is 1.36:1, `§2` green 1.82:1 (unreadable on the retail client). Let labels
  inherit the button's own colour (it follows the pressed state); mark the current choice with the button's icon.
- **Use only glyphs the pixel font has.** One other character turns the WHOLE text element (a form body, a button
  label, a chat line) into a smaller, thin fallback font. Tested in the retail game's chat (1.26.70.3, 1.26.71.1): stay
  pixel — ASCII, Latin-1 (incl. U+00A0, «», ·, º ª) except Ù Ò Ì, Cyrillic, the alphabets under "More
  languages", "—", "–", "…", "×", "≤", "∙", "■", "»", ’ “ ” „; switch — "•", "→", "✔", "✓", "▪", "►", Ù Ò Ì, ș ț. So
  bullets "∙" + U+00A0, arrows "»". (The pixel "·" looks like a short dash: a bad separator.) Gate it in tests (Prank Chest: a
  unit test on the lang files, render_forms on every rendered page).
- **A page of a form is 200 font pixels wide on a phone and shows 16 rows and a half** (2400×1080); a button below that is out
  of sight, and nobody looks for it. The first button below the text is whole up to 13 rows, its label can be read at 14, at 16 a
  strip two pixels high is left of it. Count the rows in a unit test, in every language: `rows()` in Prank Chest's
  `tests/unit/languages.test.mjs` has the letters' widths and breaks every one of 1290 photographed rows (88 pages, all 15
  languages with the pixel font) where the game does. For Chinese, Japanese and Korean it counts a row or two too many. With such
  a counter two more faults need no eye: a page that got too long, and **a row that begins with a dash**, which looks like the next
  entry of the list. U+00A0 before the dash takes its word along to the next row.
- **Keep numbers with their units:** put U+00A0 (no-break space) between them ("50\u00a0s"); the game's line wrap
  respects it (vanilla lang does the same: "%s\u00a0%%"); without it a phone wrapped "delay: 50 / s". **It costs room:** the game
  draws it 4 pixels wide and counts 9 where it looks for the end of the row, so a row with a bullet and two of these (French
  " :") breaks a word earlier than it seems to need. Counted without this, 7 of those pages were one to three rows short.
- **How the game breaks lines** (retail Android 1.26.71.1, measured 2026-12-21; it matters for Japanese and Chinese,
  which have no spaces between words): it breaks at spaces first. A run without spaces that fits a whole line but not the
  rest of the current one moves to the next line, so "∙ " or "3. " with an ordinary space stood alone. A run longer than
  a line is cut in place at any character, also right before 、 or 。, and where neither side of the cut is CJK the game
  adds a hyphen ("P-⏎rank Chest", "0.-⏎5.2"). So in these languages: U+00A0 **only** after a bullet, after a step's
  number and between a number and its unit; every other space stays an ordinary one (we first put U+00A0 everywhere, that
  made it worse). French and German also take it in their punctuation, as the game's own files do (« … », " :", " …").
  A 、 left at the start of a line: reword so that the list in brackets fits one line, then it moves there as a whole.
  A form line holds 25 full-width characters, ASCII counts half. **ja_JP and zh_TW have glyph pages of their own**
  (narrower kana), used only when the game itself runs in that language: photograph those two in a game set to them;
  zh_CN and ko_KR use the base pages and look the same in any game. Prank Chest: `tools/client-emu/languages/` (every
  page in every language on the real screen) and the unit test "the game's line breaks tear nothing apart".
- **Custom item names (`minecraft:display_name`): use a lang key that reads as the English name** (`"P-Chest"`,
  with `P-Chest=P-Chest` / `P-Chest=P-сундук` in the RP lang files). A dedicated server (BDS; Realms not checked)
  fills item names into vanilla command feedback (`/give` …) from its own English table, which has no add-on keys,
  and prints the key as is: «Вы получили prankchest.item.prank_chest * 1» (a vanilla chest comes out as English
  "Chest" there too). The retail client translates the "P-Chest" key to «P-сундук» (verified 2026-12-12). A lang key
  can't contain spaces or `=`.
- **A client keeps a server's (and an imported) resource pack by uuid + version.** Change the content but not the
  version, and every device that already has that version keeps showing the old texts (verified on retail 1.26.70.3).
  Bump the version for every build that leaves your machine; delete cached/old packs on test devices otherwise.
- The server doesn't know the reader's locale → format numbers language-neutrally ("1.5"), units as lang keys.
- **Forms (server-ui):**
  - Action forms: use only `title` + `body` + `button(text, iconPath)`; put all text in the body. (Mixing in
    header/label/divider makes button indexes depend on how a client counts elements.)
  - Modal (custom) forms: one control when possible; show a validation error by re-showing the form with the
    error prepended to the field label and the typed text as `defaultValue`.
  - `show()` resolves `canceled` with `cancelationReason: "UserBusy"` while the chat or another screen is open
    (always right after a slash command on touch devices): retry every 5 ticks for up to ~60 s and send one chat
    hint "close the chat".
  - `MessageFormData`: `button1` → selection 0, `button2` → selection 1. Its body is drawn in the game's smooth
    (non-pixel) font whatever the text — expected, not a bug.
  - Re-check rights before every write, not only when a page opens.
  - Button icons are vanilla texture paths (not an API): verify each path against `Mojang/bedrock-samples`
    (`textures/ui/mute` does NOT exist; `textures/ui/mute_on` does, but it is the crossed-out chat bubble of "mute
    chat"; "protected" is `textures/ui/icon_lock`; `textures/items/barrier` doesn't exist → `blocks/barrier`). A path
    that exists can still show the wrong thing or read badly at button size: judge icons on the rendering client (§15).
  - A path in your own resource pack works too (`textures/<ns>/sound_off`, without `.png`; retail 1.26.71.1). Draw a pair for
    on and off yourself, the game has none: of its two loudspeakers the white one has waves and the brown one hasn't, so Prank
    Chest showed waves for "off" and none for "on" from 0.5.1 to 0.6.1, until readers who had nothing but the pictures said so.
    16x16 like the item pictures beside it, and light: an icon stands on the form's dark panel, not on the grey button. Drawn by a
    script that a unit test runs again (`tools/face/make_icons.py` there).
  - Page-turn sound for the reader only: `player.playSound("item.book.page_turn")`.
- Make the form classes **swappable** for tests: `useFormClasses(fakes)` in the form module (§12).

## 6. Slash commands, rights, cheats

```js
system.beforeEvents.startup.subscribe((ev) => {
  const reg = ev.customCommandRegistry;
  reg.registerEnum("ns:onoff", ["on", "off"]);              // enum names need the namespace
  reg.registerCommand({ name: "ns:sound", description: "…",
      permissionLevel: CommandPermissionLevel.GameDirectors, cheatsRequired: false,
      optionalParameters: [{ name: "ns:onoff", type: CustomCommandParamType.Enum }] },   // Enum param name = enum name
    (origin, state) => { /* read-only: system.run(() => …) for writes; return {status, message?} */ });
});
```
- `CustomCommandResult.message` is a plain string → send translated chat with `player.sendMessage(RawMessage)`;
  return an English `message` only for the server console.
- **The command parser:** a `String` parameter can't take `30` (lexed as a number) or `1:30` (split at `:`). Use
  `Float` + an optional unit `Enum` (`/ns:delay 2 m`), keep free-form text for form fields.
- Command parameters can't be redefined on `/reload` (only the closure) → restart the server after changing them. **A changed
  description counts too** ("Custom Command reload failed, cannot change parameters for …", one line in the log): that command
  is gone until a restart, and two checks of a long suite fail for no visible reason. Let the runner look for that line.
- `CustomCommandOrigin`: `sourceEntity` (the player, or the NPC for NPC dialogue), `initiator` (the player who
  clicked the NPC), `sourceType` Block | Entity | NPCDialogue | Server.
- **Rights:** `isAdmin(p) = p.playerPermissionLevel === Operator || p.commandPermissionLevel >= GameDirectors`.
  The local world's host and a Realm's owner are Operators; joiners default to Member.
- **Script-run commands bypass rights and cheats:** `player.runCommand()` / `dimension.runCommand()` from a script
  is held neither to that player's permission level nor to the cheats setting (verified). So: (1) commands check
  `isAdmin` themselves for any player source (except NPC dialogue) — defense in depth; (2) "a real player can type
  it with cheats off" can only be tested with a real client (§13).
- With `cheatsRequired: false` and `GameDirectors`, operators use the commands with cheats off (verified with a real
  client: `/time set` → `commands.generic.disabled`, our command works). Note: in add-on worlds achievements are
  off anyway, by the game's rules (add-ons from outside the Marketplace; what we saw instead: `metadata` in §2).
- With cheats off, a **mistyped** custom command (`/vcam:exit` for `/vcams:exit`) gets the same
  `commands.generic.disabled` («Cheats aren't enabled in this world.» / «В этом мире не включены читы.»), not
  «Unknown command» (retail 1.26.70.3, a local world): tell players and testers that this answer means a typo.
- Keep `/scriptevent ns:*` admin commands too — the server console and tests use them (they need cheats in a world).
- **Ship diagnostics from day one:** `ns:status` (counters: objects, timers, actions since load, items given),
  `ns:scan [radius]` (nearby objects, the add-on's marked; from the console around every player), and a verbose log of every
  event on the fragile path (tick, cells, held item, marker) that **only the tests can switch on**: CurseForge's
  [Code and File Safety Policy](https://support.curseforge.com/support/solutions/articles/9000305672-code-and-file-safety-policy)
  wants no debug commands in a release file (we had one up to 0.6.2). On the LAN server
  `BDS_CONTAINER=<ns>-play tests/e2e/bds-cmd.sh "<command>"`; `clear @a <item> -1 0` counts a player's items without
  removing them. Run them first when someone reports a failure (§1).

## 7. Settings and persistence

- One option registry (`settings.js` `OPTIONS`: id, type duration|bool, default, min/max, presets, label key, icon,
  hidden). The form's buttons are written by hand per option; a new option = one entry + a button + lang keys + a test.
- Stored as one JSON world dynamic property, **v2 diff-only** (`{"v":2, …only non-defaults…, …unknown keys
  kept…}`), older formats read, values validated and clamped on load, unreadable JSON → defaults (logged).
- Admin entry points (commands, scriptevent) must clamp exactly like the stored value will be clamped, or the live
  value and the saved one differ after a restart.
- One-time world flags (e.g. "the guide book was given") are set only when the thing really happened (a full
  inventory = pending, offered again on the next join).
- **A switch for a block that keeps records** (Prank Chest 0.6.4, `switchTo()` in main.js):
  - Say first what "on again" means for what happened meanwhile, in one sentence a player can check ("what's already in them stays safe,
    only what you put in later gets worse"), and build that. Skipping the switched-off blocks is the short way and can't keep any such
    promise: nobody has seen what was put in. Ours go on being looked at and count everything as done.
  - Let somebody read that sentence who knows nothing else. "Safe until you take it out" was our first wording: readers in three languages
    took it to mean that a thing goes bad when it is taken out. Say both halves of a rule, not one half and where it ends.
  - Save the switch and the records it changes **in the same tick**. With the usual "dirty, saved at the next look" a world that is closed
    in between remembers only one of the two (found by random worlds that switch and close at any moment, not by a reader).
  - A form shows what was true when it was opened. Two operators can have the same page open, and the second press on "off" means "on"
    like the first: do nothing if the setting has that value already, or it repeats whatever switching does besides.
  - Look through every text that describes the block while it is on (its page, what a check with a tool says, the line for whoever
    places one, numbers such as "3 waiting"), every place that names the switches, and "Reset to defaults".
  - An older version doesn't know the new key: test it (it keeps the key and works as if the switch were on), and say so in the notes.

## 8. The test pyramid (what proves what)

| Layer | Proves | Can't prove |
|---|---|---|
| Unit tests (node) | pure logic, tables, parsing, lang files, item JSON | anything the engine does |
| `tsc` typecheck | API names/signatures of the pinned Script API | code behind `any` |
| `tools/names.mjs` (a second; part of `npm run typecheck`) | names and exports that don't exist in the test scripts a server or a bot runs: there one shows up only minutes into a run | their types |
| Headless BDS E2E (scripts) | engine behaviour: events, containers, pistons, explosions, chunks, restarts, persistence | client-side UI, real rights/cheats |
| Simulated players (GameTest) | player actions in the world: place, break, use items, inventories | forms, Operator rights, real command checks |
| Scripted player (fake forms) | every page/button/flow of the forms, chat messages, the texts as rendered | the real form serialization, looks |
| Real-client bots (bedrock-protocol) | real rights, cheats, command visibility, real forms as sent to clients, chat/sounds as sent, client item use | how it looks/sounds on a screen |
| Real rendering client (retail game in the Android emulator, §15) | pages as drawn, icons, wrapping, colours, touch buttons, item/block looks, both languages; which sounds the client plays and when (`record.py`) | how loud a sound feels, other platforms' layouts |
| LAN playtest / beta tester | loudness, fun, iPad/Windows layouts | — |

Run order: unit + typecheck (seconds) → `tests/e2e/all.mjs` = full E2E on the played game versions (~10 min each), smoke on
the minimum version, `--nocheats` and `--bots`, all side by side (§10) → rendering client walk (§15, both languages) → beta
tester.

## 9. Unit tests and static checks

- `node --test tests/unit/*.test.mjs` (no deps). Test the pure modules exhaustively (state machines: moves, splits,
  merges, swaps, size changes, serialization round trips, version migration).
- Rules tables: expected ladders, "never an upgrade", no cycles, every entry covered by the UI. Where a note covers entries ("axes go
  like the pickaxe"), let the test count only those, and ask for the thing the note points at: ours took the pickaxe itself for
  covered, and from 0.5.1 to 0.6.1 no page said what becomes of an ordinary one (only the golden one had a row). Then take every row
  and every note out of the UI once, by script: the repaired test still missed ten of 39, because it took all armor for covered,
  counted what a row merely names at its end, and never asked whether the notes themselves are there.
- **Generated UI content**: check every arrow/step the UI claims against the real rule table (a line that says
  "A or B → C" must mean both A and B become C).
- Lang files: all keys used in code (string literals + dynamic prefixes) exist in every language; same key sets;
  same `%s` counts; no edge spaces; project naming rules.
- RP assets: no file at a path that the game uses unless intended. In Prank Chest a unit test (`face.test.mjs`) walks through the
  whole RP: only new files under our own names, no `item_texture.json`, no icon for the look-alike items; it also runs the
  script that draws the model and the texture and compares, so nobody edits those by hand. With your own textures and models (the scaffold's
  `tests/unit/assets.test.mjs`): every atlas entry resolves to a file under your namespace folder, every item icon /
  block `material_instances` key is in your atlas or the vanilla one, every geometry id exists, pack icons equal.
- No add-on display value equals a vanilla lang value (name collisions, §5).
- Item JSON: identifier, icon key, stack size, glint, interact button key resolves in the vanilla lang shipped with
  BDS (`resource_packs/vanilla/texts/*.lang`); every `display_name` is a lang key that reads as its English name.
- Lang values use only glyphs the game's pixel font has (§5); colours used in generated pages reach a minimum contrast
  against the measured panel colour, with a table of colours **measured on a real client** (not documented hex).
- **A rebuild that must change nothing** (a common base before a new feature): let the released scripts (`git archive <tag>`)
  and the new ones live through the same random worlds in a small stand-in for the game's modules, and compare everything they
  do there, line for line (skill `assets/examples/tests/{same_as_released.test.mjs, model/}`, 300 lines). 40 worlds of 1500
  actions take five seconds, reach branches no end-to-end test had (a chest placed without a marker, two chests in a row on a
  piston) and noticed all nine planted mistakes that a player could have seen. Not a proof of what the engine does: a
  comparison. `registerHooks` (Node 22.15+) puts the stand-in in place of `@minecraft/server`; a query on the import
  (`main.js?n=2`) starts the scripts afresh, which plays a restart of the world.
- **The same worlds with rules of their own** (`tests/model/kinds_life.mjs`): the model knows who may be bitten now, which chest
  may shuffle, who may read which hint, and stops where the scripts say otherwise. 200 worlds take a quarter of a minute. When
  they disagree it is the model's mistake more often than not; look before you repair either. Then take each correction in the
  scripts back once: a world has to notice.
- **Three ways in which a scene passes or fails for the wrong reason** (all of them ours, 2026-12-30): a helper that empties the whole log when it is asked about one player,
  so the next question always gets "nothing" (forget only that player's lines); a count of all pictures in the world, when a second chest that is only there for
  another check shows one now and then (red one time in four: run a new scene twenty times); a planted fault "noticed" by a scene that was failing anyway (first the clean code, then the faults).

- **On a clean machine as well** (`.github/workflows/check.yml`, free for a public repository): type check, unit tests and the build, twice,
  with the same sum, on every push. It finds the file that was never added, the path that only exists on your Mac and the tool that only
  macOS has. `fetch-depth: 0` if tests or the build ask the tags. No game server there (whoever runs one accepts Mojang's EULA), nothing
  uploaded (a file with a version's number that isn't that version's file must not get into anybody's hands), `permissions: contents: read`.

## 10. Headless BDS end-to-end tests (Docker)

Files to copy: `tests/e2e/{docker-compose.yml, all.mjs, run.sh, run-filter.sh, build_test_pack.py, enable_beta_apis.py,
bds-cmd.sh, render_forms.mjs, scripts/e2e_entry.js, scripts/e2e_tests.js}`.

- Image `itzg/minecraft-bedrock-server`, **`platform: linux/amd64`** on Apple Silicon (the arm64/box64 variant
  crashes). `VERSION=<exact BDS build>`; one data dir per version (`.data-<version>/`).
- **Give every compose file a project name** (top-level `name: <ns>-e2e`, `name: <ns>-playtest`; the scaffold does):
  compose names a project after its folder, `e2e` / `playtest` in every repo, so `compose up` in one add-on would
  recreate — remove — another add-on's container. Prank Chest's are still the legacy `e2e` / `playtest`.
- **Test build of the pack** (`build_test_pack.py`): the real BP + the test scripts + a dependency on
  `@minecraft/server-gametest` `1.0.0-beta` (simulated players only exist as real `Player` objects in a pack that
  binds gametest; world dynamic properties are per pack, so tests must live in the add-on's own pack). The entry
  imports the real `main.js` first, then the tests. Files are rewritten in place (bind mount; `/reload` can't find
  re-created files). Never ship it.
- **Beta APIs experiment** for simulated players: `enable_beta_apis.py` edits a stopped world's `level.dat`
  (8-byte header + little-endian NBT; adds the `gametest` experiment).
- `world_behavior_packs.json` written by run.sh with the manifest's uuid + version.
- **Console commands** (`bds-cmd.sh`): the image's `send-command` fails under Rosetta (the exe symlink points at
  the emulator), so write to `/proc/<pid>/fd/0` of the process whose cmdline is `bedrock_server-*`. Console
  commands work with cheats off.
- `bds-cmd.sh` must match only the process whose command line STARTS with `./bedrock_server-` and skip its own pid:
  a looser `*/bedrock_server-*` also matches the `bash -c` doing the search (its script text contains the pattern),
  and the command silently goes into its own stdin — that was the "console input sometimes dropped" flake.
- **Triggering tests:** `scriptevent ns_test:run [filter]` from the console; results are one JSON line each:
  `PRANK_E2E {"test":…,"check":…,"pass":…,"detail":…}`; `{"done":…}` at the end. The report (python in run.sh)
  parses them, **fails on unparsable lines and when the suite's reported failure count differs from the parsed one**.
- Console input is sometimes dropped right after a (re)start → resend until the log shows
  `Script event <id> has been sent` (match the id only, not the message).
- `setupWorld()`: a ticking area over the test region (`tickingarea add … name true`), wait until loaded, lay a
  floor, clear the air, gamerules (`doTileDrops`, no mob spawning, no daylight cycle), short delays for timers.
- **Persistence across a restart:** phase A (build state, save expectations in a test dynamic property) →
  `docker compose restart` → phase B (check).
- Ticking areas: at most 10, together at most 100 chunks, and what was taken away in this tick still counts: `remove_all`, a second or
  two, then the new ones. Too much is refused by the command only, and the tests fail later with `LocationInUnloadedChunkError`.
- **Chunk unloading:** separate ticking areas per chunk; remove one and wait until its blocks read `undefined`;
  wait for leftover areas from interrupted runs to unload before re-adding (else you see the old chunk for a tick).
- Modes: full (default), `--smoke` (builds < 1.21.120 have no world-level simulated players; script-only checks on
  the minimum version), `--nocheats` (only the tests tagged `{ nocheats: true }`), `--bots` (§13), `--keep`; a
  selection that matches no test fails instead of passing as 0/0; `run-filter.sh "name,…"` hot-reloads with
  `/reload` and runs a subset on a running server (not for new files or changed command parameters).
- Changing env (cheats, default permission) **recreates the container → its log starts over**: compute log offsets
  after `docker compose up -d`, or wait by timestamp (`docker logs --since`).
- **What a run has to look at besides its checks** (December 2026: both had gone unread for months): the *exit code* of every
  program that plays (a bot that crashes half-way leaves fewer checks, not a failed one, and `|| true` hides it), and *script
  errors in the server's log while the tests play*, not only while the pack loads: `[A-Za-z]*Error: |Unhandled|ran with error`
  without your own output and the few harmless ones (`FormRejectError: Player quit before responding`). The same goes for a
  stand-in of the game: collect `console.warn` and end the world on an error; it showed a TypeError in 14 of 24 random worlds.
  And don't swallow exceptions with a debug message in the add-on: nobody will ever read it.
- **Never edit run.sh while it runs** — bash reads it as it goes and the end of the run breaks (a new file moved over it
  with `mv` is fine: the running bash keeps the old one).
- **Everything side by side** (`tests/e2e/all.mjs`, December 2026): what a change needs is 16 runs on four game versions, among
  them two full suites of 10 minutes each, in about 15 minutes instead of an hour and a half; `all.mjs release` adds the other
  combinations (39 runs, an hour and more). A server mostly waits for ticks (5–8 % of a core), what counts is
  memory: 0.5 to 0.9 GB each, look at `docker stats` for the others' first. `E2E_RUN=<name>` gives a run its own container,
  compose project, free port, build folder and an APFS clone of `.data-<version>` (never clone one that a server is using);
  `E2E_SOURCE` is a copy of the source from the start, so that all runs test the same while you go on editing. What its review
  found, for the next runner of this kind: **one at a time** (a lock file with the process id: without it a second start replaces
  the first one's source, and its later runs test something else); **count what really passed**, not what didn't fail
  (`SERVERS=0` said "12 of 12 runs passed" without playing anything); save `docker logs` *before* the container goes, or a run
  that hangs leaves no trace; stopped from outside, stop the children's process groups, so that they tidy up; whatever installs
  something (`bot/setup.sh`) runs once before the queue.
- **A throwaway world in ~5 s** (render scenes, spikes) without the image's entry script: clone the cached
  distribution (`cp -Rc` of `bedrock_server-<v>`, `behavior_packs`, `resource_packs`, `config/default`, `data`,
  `definitions`, …), write `server.properties` and `world_*_packs.json` yourself, then `docker run --pull=never
  --platform linux/amd64 --entrypoint /bin/bash -e LD_LIBRARY_PATH=. … -c 'mkfifo /tmp/c && exec 3<>/tmp/c && exec
  ./bedrock_server-<v> <&3'`. A FIFO on stdin is what makes console commands answer (a pseudo-terminal only echoed
  them). Label the container with its owner and folder; stop it with the console `stop` (`tools/client-emu/scene.sh`).

## 11. Simulated players (GameTest) — what they can and can't do

- `gt.spawnSimulatedPlayer({x,y,z,dimension}, name, GameMode.Survival)`; `setItem(stack, slot, select)`,
  `selectedSlotIndex`, `lookAtBlock`, `useItemInSlotOnBlock(slot, pos, face, faceLocation)` (fires
  `playerInteractWithBlock` and places blocks), `useItemInSlot` (fires `afterEvents.itemUse`), `breakBlock`,
  `teleport`, `remove()`/`disconnect()`.
- `playerInteractWithBlock` fires for simulated players when they use something in the hand on a block
  (`useItemInSlotOnBlock`), a chest too, and can be cancelled there: so a tap on a chest is testable. **Not** for
  `interactWithBlock` = bare hands (that opens the chest, and the script hears nothing); `isFirstEvent` is always **false** for them → treat a tap as a new press if `isFirstEvent` or no tap from
  that player in the last ~10 ticks.
- They are Members (`playerPermissionLevel` 1, `commandPermissionLevel` 0). `commandPermissionLevel` is writable
  (tests set `GameDirectors`); **`/op` from a script does not make them Operators** → the Operator branch needs a
  real client.
- `player.runCommand()` as them bypasses rights and cheats (see §6).
- **Another pack's script may not see them:** on BDS 1.26.13.1 a script that doesn't import `@minecraft/server-gametest`
  gets `undefined` for a simulated player (`ev.player`, entries of `getAllPlayers()`); 1.26.71.1 gives it the object.
  Tests with a released pack next to the test pack: add the import and the dependency to the released one.
- Clean up: remove sims at the end, don't leave them standing where a later test builds; remove inside try/catch. A second one
  with the same name is called "name(2)", and removing by name then takes the older one. Where something waits until nobody
  looks, remove all of them at the *start* of a test: one left over 12 blocks away made three checks fail, in the full suite only.
  Those of a run that was cut off are still there after `/reload`, unknown to the new script: go through `world.getAllPlayers()`
  once at the start (names with your prefix, `remove()`).
- **They can use what is in their hand only every ten ticks.** Earlier `useItemInSlotOnBlock` returns false and no event comes
  (1.26.13.1, 1.26.71.1). A test of two quick taps was green without its second tap. Let the helper that taps throw when the
  script heard nothing or saw another state (standing instead of sneaking) than the test meant; play quick taps with bots.
- **They can ride, swim and fly**: `boat.getComponent("minecraft:rideable").addRider(sim)`, `swim()` in water two blocks deep,
  `fly()` in Creative; in a boat `isOnGround` is true, in a minecart it isn't. (`glide()` right after a teleport doesn't start.)
- **They walk, they never run**: 0.216 blocks a tick at most, whatever `moveToLocation` is told as its speed (1.26.71.1), and it takes them a tick
  and a half to get going. A real player sprints at 0.281 and jumps along at 0.356. For somebody who runs give them the effect: `speed` 0 makes
  0.26 of it, `speed` 1 makes 0.30. "Nobody gets away" was a finding about our test, not about the thing that ran after them.
- **How to hit something that moves**: a snowball spawned above an entity of ours that stands or is pushed is always reported
  (`entityHitEntity`/`projectileHitEntity`), above one that runs it falls behind. Give it the runner's own velocity.
- **An abyss has to be built upwards**: `fill` below the bottom of the world does nothing, and says so only in the log. In a flat world at y −60 an
  "edge" was four blocks deep until the whole course stood on a platform.
- **Count what your script does to them, not where they end up**: wrap `Player.prototype.applyKnockback` and the like. Somebody in
  a boat hardly moves anyway, so "they stayed where they were" passes without the guard you want to test.
- **Things that fall out of a chest**: one in 650 comes down more than 1.6 blocks from its middle (1.8 at most), and the player
  may pick some up. Count within three blocks, plus what their bag has gained.
- **A test that turns the player round between two taps hides the bugs of everybody who doesn't turn.** Tap twice from the same
  spot, with the head as it was, at least once for every rule about "they have just opened it".
- **"It waits while X" passes for every other reason to wait as well.** "The chest keeps still while its window is open" was
  green because the player was looking at it, and there the rule about looking had held it back: without the rule about the
  window nothing changed. Take the other reasons away (turn the head, send the friend off) and ask for the precondition in the
  same check (the scripts count it as open, *and* nothing has moved).
- **Lanes side by side see each other.** Eleven players in a row, eight blocks apart, and a friend who looks at one chest looks
  at its neighbours too: two more "keeps still" lanes were green thanks to that friend. Keep lanes further apart than the rule
  reaches, or put the one with a friend at the end.
- **What the add-on does by itself runs into the test as well**: ours greets whoever joins 40 ticks later, and a test that had just
  spawned two players was in the middle of its work then. Whether a new check noticed the fault it was written for hung on the
  tick at which the test began: 38 times out of 40 the greeting had put right what the check looked at. Wait until it is over
  (`sleep(45)`), and let every new check run once against the scripts from before the repair (`E2E_SOURCE=<copy>`): it has to
  fail there.
- **Break the rules on purpose, several in one build**: six rules broken in a copy, one run of the tests that belong to them
  (three minutes), and every new check has to fail once. A result thrown away (`await waitFor(…)` alone on a line) and a fixture
  that is exempt from its own check are the two things to look for when one doesn't.
- `import * as gametest from "@minecraft/server-gametest"`: before 1.21.120 there is no `spawnSimulatedPlayer`, and a named
  import of it stops the whole script. A player sees what a sim holds only after the slot has changed (`selectedSlotIndex`).
- Things a script can't make (a filled bundle, a map, a shulker box with things in it): `loot insert`, breaking a filled
  shulker box, or a structure file (`structure load`; Prank Chest writes one with `tests/e2e/make_box.mjs`).
- **A chest of the world with its loot still to come** is such a file with `LootTable` (and `LootTableSeed`) in the chest's data.
  Until somebody opens or breaks it, a script finds it empty, and neither reading nor writing brings the loot. At the first
  opening the game puts it in, in a double chest over all 54 slots: for a script that watches the chest these are things that
  have just been put in (1.26.13.1, 1.26.71.1).
- A simulated player never closes a window, and with one open opens no other (`interactWithBlock` still says `true`): take a new
  one for every chest. An experiment without that seemed to show that chests lose their loot.
- **Recipes without a player**: a crafter block follows the recipes of the crafting table, tags included. `setblock … crafter`,
  `replaceitem block x y z slot.container <slot> <id> 1` for each field, a redstone block beside it, and within 12 ticks the
  result lies there as an item (1.21.100.7, 1.26.71.1).
- **Did our handler cancel it?** A second subscriber in the same script context, registered after the add-on's, is still called
  and sees `ev.cancel === true` (1.26.13.1, 1.26.71.1). A test build can write down every tap and its verdict that way.
- `player.isSneaking` can be written; the view after `teleport(..., { rotation })` is there two ticks later. An after-event
  comes at the end of its tick: wait two before looking. An entity killed with `/kill` stays valid for about a second.
- The ItemStack of `getEquipment()` mustn't be a temporary: `getEquipment(slot).getComponent(…)` throws later when the stack is
  gone. Keep it in a variable.
- **How long do the add-on's ticks take?** A file loaded before `main.js` wraps `System.prototype.runInterval` and adds up
  `Date.now()` over 200 ticks (`tests/e2e/scripts/clock.js`); one tick alone is too short for that clock. Then build the worst
  case (200 of your blocks around three players) and hold it to a tenth of a tick.

## 12. The scripted player: recording forms, chat, rendering pages

Goal: test every form flow headlessly. Pattern (see `tests/e2e/scripts/e2e_tests.js`, "Scripted player"):
- The form module exports `useFormClasses(ui)`; the test swaps in **fakes** (`FakeAction/FakeModal/FakeMessage`)
  whose `show()` records `{kind, player, title, body, buttons[{text, icon}], fields, b1, b2}`, logs it as
  `PRANK_E2E {"form":…}`, and resolves from a **script of answers** (`press(langKey)`, `pressAt(i)`, `typeIn(text)`,
  `confirmYes/No`, `busy`). Answers check the form kind; an answer that doesn't match counts as missed.
- The fakes also **shadow-build a real server-ui form** with the same calls (never shown) → content the real
  builders reject fails the test; `show()` probes read-only mode (a harmless `setDynamicProperty`) and passes every
  text through `player.onScreenDisplay.setActionBar(m)` (throws on a bad RawMessage).
- `drive(start, script)`: start the trigger (a real item use / tap by a sim), answer in order, settle > the book's
  debounce, return the forms shown; `left` = answers not reached or missed.
- **Chat capture:** wrap `Player.prototype.sendMessage` (SimulatedPlayer extends Player); prove it with a probe
  message before trusting chat checks.
- **Assertions on RawMessages, not text soup:** find the `{translate: key}` node and read its `with` arguments;
  compare durations with units kept (`durText` → "50 s", vs the pure `durationText`), counts with the real values.
- `render_forms.mjs <log> <vanilla texts> <out>` renders every recorded form with the RP lang + the vanilla lang
  shipped with BDS (real item names) into `forms-<language>.md`, one file per language of `languages.json`; **a missing
  key, a text that gets fewer values than it has places for, a colour code in a button label, or a character outside the
  pixel font fails the run**. Send that file to the owner — it is the cheapest "screenshot".
- Each scripted test must run alone (`ensurePlayers()` spawns/ops/gives what it needs; reset settings at the start).
- **Name tests after the checklist:** number the in-game checklist items (V1…Vn in QUESTIONS.md) and call the
  scripted-player and bot tests after them ("player V4", bot "V10"). The checklist then says per item: covered by the
  scripted player / the bots / the rendering client, or still needs a person — the beta checklist keeps only that.

## 13. Real-client bots (bedrock-protocol)

Files: `tests/e2e/bot/{package.json, setup.sh, lib.mjs, items.mjs, run_bots.mjs}`; `run.sh --bots`.

Setup:
- `bedrock-protocol` (PrismarineJS) in its own folder, `npm install --ignore-scripts` (`raknet-native` has no
  prebuilt binary for macOS arm64/Node 24 and needs cmake) and the pure-JS RakNet: `raknetBackend: "jsp-raknet"`.
- **Patch jsp-raknet's RakNet protocol 10 → 11** (`setup.sh`; the server answers 0x19 "incompatible protocol 11").
- BDS: publish UDP (`"127.0.0.1:19140:19132/udp"`; keep 19132 for the LAN playtest server), `online-mode=false`, bots use
  `offline: true`. Map BDS → protocol: `MCPE;…;944;1.26.13` in the RakNet pong → `version: "1.26.10"`
  (minecraft-data `protocolVersions.json`). BDS ≥ 1.26.5x defaults to NetherNet for clients — check transport.
- A raw RakNet ping in node (`tests/e2e/bot/ping.mjs`) tells whether UDP reaches the server at all.
- **The bots lag the game.** bedrock-protocol 3.61.0 speaks up to 1.26.60, so `--bots` runs on BDS 1.26.13.x
  (protocol 1.26.10) and 1.26.66.x (1.26.60), not on 1.26.70.x. `run.sh` maps the BDS build to the bots' protocol
  before the server starts and refuses an unknown build (`BOT_PROTOCOL=<x.y.z>` to try one). A newer protocol needs a
  newer bedrock-protocol (an npm download: ask the owner) and a re-check of the packet details below (1.26.60 already
  moved inventory updates into `inventory_transaction`). Until then the newest build's real-client coverage is the
  rendering client (§15).

What a bot sees and does (verified):
- `update_abilities` → `{permission_level: member|operator, command_permission: normal|operator}`; console `op <bot>`
  makes it a real Operator.
- `available_commands` → every command with its `permission_level` (our commands: `gamedirectors`); a Member's
  client hides those above its level.
- `command_request` `{command:"/x", origin:{type:"player", uuid, request_id, player_entity_id:0n}, internal:false,
  version:"latest"}` → `command_output` (`success_count`, `output[].message_id`: `commands.generic.error.permissions`
  for a Member, `commands.generic.disabled` for cheat commands with cheats off; custom commands' result message).
- `text` packets, `type: "json"`: `message` = RawMessage JSON (`{"rawtext":[{"translate":…,"with":…}]}`).
- `modal_form_request` `{form_id, data}`: `data` JSON — action form `{type:"form", title, content, buttons|elements
  [{text, image:{type:"path", data}}]}`, custom form `{type:"custom_form", content:[{type:"input", text,
  placeholder, default}]}`, message form `{type:"modal", content, button1, button2}`; texts are RawMessage JSON.
- `modal_form_response` `{form_id, has_response_data, data, has_cancel_reason, cancel_reason}` — action: data
  `"<button index>"` (index among `type:"button"` elements), custom: `'["1,5"]'`, message: `"true"` = button1 /
  `"false"` = button2; close: `cancel_reason: "closed"`, busy: `"busy"` (the protocol's enum names; server-ui re-shows
  the form ~350 ms later with a new form_id); `data: "null"` → FormRejectError "malformed". form_id is server-wide.
- **Sounds:** script sounds (`dimension.playSound`, `player.playSound`) arrive as `play_sound {name, coordinates =
  position×8, volume, pitch}`; vanilla ones as `level_sound_event {sound_id, position, extra_data}`.
- **A chest opening:** `container_open {window_id, window_type:"container", coordinates}`, then `inventory_content`
  of that window; `inventory_slot` reports changes while it is open.
- **Using items like a real client** (`tests/e2e/bot/items.mjs`, verified on BDS 1.26.13.1):
  1. after `spawn` send `serverbound_loading_screen {type: 2}`, and stream `player_auth_input` every 50 ms (eye
     position, yaw/pitch, `tick` from `start_game.current_tick` +1 per packet, `handled_teleport` once after a
     `move_player` teleport) — without both, BDS ignores the hotbar selection and rejects item use (with an
     inventory resync);
  2. track the inventory from `item_registry` (network id → name), `inventory_content` / `inventory_slot` /
     `inventory_transaction` (a /give or script `setItem`/`addItem` can arrive there first — on protocol 1.26.60 ONLY
     there, as an action with `window_id: 0`, where 1.26.10 says `inventory_id: "inventory"`; empty slots are items
     with `network_id: 0`);
  3. select the slot: `mob_equipment {runtime_entity_id, item: inv[slot] exactly as received, slot, selected_slot,
     window_id:"inventory"}` (the server checks `held_item` against `inv[hotbar_slot]`; scripts read the selected item);
  4. use in the air: `inventory_transaction {transaction:{legacy:{legacy_request_id:0}, transaction_type:"item_use",
     actions:[], transaction_data:{action_type:"click_air", trigger_type:"player_input", face:255, hotbar_slot,
     held_item, player_pos, click_pos:{0,0,0}, block_position:{0,0,0}, block_runtime_id:0,
     client_prediction:"success", client_cooldown_state:"off"}}}` → `world.afterEvents.itemUse`;
  5. use on a block: `action_type:"click_block"`, `block_position` = the clicked block, `face` 0 down 1 up 2 −z 3 +z
     4 −x 5 +x, `click_pos` on that face, and **`block_runtime_id` = the clicked block's network id** — hashed ids
     (`block_network_ids_are_hashes`): FNV-1a 32 over the little-endian NBT `{name, states (sorted keys)}`
     (`blockHash()` in items.mjs; e.g. stone, `minecraft:chest {cardinal_direction:north}`), or learn it from
     `update_block`. With 0 the server rejects the click — but the add-on's `playerInteractWithBlock` still fires.
     A placed block's facing comes from the yaw of EARLIER auth packets: look, wait ≥ 2 ticks (300 ms), then click;
  6. don't read success from the resync packets (they come on success too) — check the outcome through the hooks.
- Console `give <bot> <item>` fails for items with `menu_category: none` (use the add-on's own command or a hook);
  reconnecting with the same name right after a disconnect → kick `server_id_conflict` (wait ~9 s).
- `command_output` comes back only when the command returns a message (an engine error does, a custom command that
  answers in chat doesn't) and BDS doesn't echo `request_id` → match outputs in order and judge commands without
  output by their effect (state through a hook, the chat message).
- `update_abilities` is broadcast for every player — keep only packets whose `entity_unique_id` is the bot's own
  (`start_game.entity_id`), or a guest bot "becomes operator" when the host is op-ed.
- BDS ≥ 1.26.5x defaults to `transport=nethernet`; the bots speak RakNet → `run.sh --bots` sets `transport=raknet`
  (allowed value; game logic is the same — real clients on the LAN server use NetherNet).
- Hook arguments must not reuse the request's own field names (an item `id` overwrote the request `id` → the reply
  was never matched).
- The research scripts that established this are in `tests/e2e/bot/research/` (r*/ver* .mjs).
- **Bridge to set the scene and look**: the runner sends `scriptevent ns_test:bot {"id":N,"op":…}` through the
  console, the test build answers with a log line `PRANK_BOT {"id":N,…}` (`botHook` in e2e_tests.js); the runner
  tails `docker logs -f` and matches the id. Ops: setup, settings, player state, give, tp, open a page, place a
  chest, read a block, stats.
- Bots print the same `PRANK_E2E` check lines and form records → the same report and renderer.
- **Differences by protocol**: 1.21.100 works for a BDS 1.21.100.7. On 1.26.60 `player_auth_input.input_data` is a *list* of
  flag names, and every action in `item_stack_request` needs `legacy_type_id`. Sneaking is `sneaking`, `sneak_down` and
  `sneak_current_raw` in every packet, with `start_sneaking` and `sneak_pressed_raw` in the first.
- The device a script sees (`player.clientSystemInfo.platformType`) is `PlatformType` of the login's skin data: 0 desktop, 1
  mobile, 2 console. The same player again after leaving: the same name (we also kept `SelfSignedId` and `ClientRandomId`),
  and not before the server has logged "Player disconnected".
- BDS ignores a tap on a chest while that player has another window open: close it first (`container_close`), and close
  everything at the end of a scene, or the next scene fails for a reason of its own. Go by the packets (`container_open`,
  `container_close`), not by a fixed wait: on a busy computer the window came after it, was never closed, and nothing opened any more.
- **Wait in the server's time, not in your own.** On a busy computer its second lasts two, and a scene of ours that slept 600 ms before
  the next tap failed on two versions although the add-on was right. A hook that answers after so many *ticks* (`rest()` in `run_kinds.mjs`) also says how
  much slower the server was; limits for "gone after a second" are multiplied by it. The same with answers: give up on a click in a
  window after five seconds, not after 0.4 (the stack was out, the bot said it wasn't).
- **Empty the cursor before closing a window.** What a bot leaves there stays there on the server, and every later *take* is refused
  (three versions). The game itself puts it into the inventory; for one stack out, *place* it straight from the container into the
  inventory.
- A script that sets `player.selectedSlotIndex` arrives as `mob_equipment` for the bot's own runtime id, not as `player_hotbar`.
- **Creative by itself or by command** are two different things: `gamemode=` in server.properties counts only for a world still to be
  made; an old one has `GameType` in `level.dat` (`enable_beta_apis.py --creative`). `start_game` tells both: `player_gamemode`
  ("fallback" = none of their own) and `world_gamemode`.
- **What a bot can't do**: it has no physics. A push arrives as `set_entity_motion` and the server's own idea of where it stands,
  but it neither falls nor lands. It sees and hears everything in view distance: filter pictures, sounds and particles by where
  they are. Peaceful worlds heal it between two checks (`difficulty easy` + `gamerule naturalregeneration false`).
- **Leaving the game**: the server notices it only when it logs "Player disconnected"; wait for that line before you look at
  what the add-on does about it.
- **One console for all bots.** `docker exec` for each line costs 0.1 s and stands in the way of everything else: keep one
  `docker exec -i … bash` open and write lines into it (`consoleCmd` in `lib.mjs`). Then two clients can play different scenes at
  the same time (`run_kinds.mjs`: a "computer" and a "tablet"), each check with the name of its scene.

## 14. LAN playtest server for real devices

`tools/playtest/start.sh` (copy it): BDS with the BP/RP mounted live from `src/`, creative flat world,
`texturepack-required=true`, online mode on, everyone operator by default (`DEFAULT_PLAYER_PERMISSION_LEVEL=member`
for a member view), `ALLOW_CHEATS=false` to test without cheats.
- **BDS ≥ 1.26.5x only accepts NetherNet** (HTTP signaling on TCP 19132 + UDP): `transport=nethernet`,
  `server-udp-ports=<host LAN IP>:19132:19132` behind Docker NAT; publish 19132/tcp and 19132/udp. RakNet is
  rejected by current clients.
- The client's game version must equal the server's (`BDS_VERSION`).
- Restart (not `/reload`) after adding script files; the start script rewrites `world_*_packs.json` with the current
  versions.
- Device: Play → Servers → Add Server → host LAN IP, port 19132.
- **Every device that joins caches the pack version**: the server mounts `src/` live under the manifest's version, so
  after a text or RP change bump the patch before a device rejoins (or port `scene.sh`'s content-derived pack version,
  §15). Internal builds (LAN, emulator) are `0.X.0`, the public build bumps the patch (Prank Chest: 0.5.0 internal →
  0.5.1 public). The build guard only knows git tags: tag an internal handout (`v0.6.0-internal`) to protect it.
- Port 19132 is Bedrock's default and every add-on's LAN server uses it: one at a time on a Mac (`start.sh` names the
  container that holds it). Never stop another project's play server — a tester may be on it.

## 15. Real rendering client (Android emulator + retail game)

The one layer that sees and hears what a player does: the **retail** Bedrock client (Google Play build) in the
official Android Emulator on the Mac, driven by `adb`, read with macOS Vision OCR. Tools: `tools/client-emu/`
(README, CAPTURE, SCENE, VISION). Researched and built by Codex, reviewed and re-run by Claude
(`docs/agents/tasks/2026-11-30-client-emulation/`: FINDINGS, the screenshots in `artifacts/retail/`).
Verified 2026-12-12: retail 1.26.70.3 (Android versionCode 972607003; since 2026-12-21 the AVD has 1.26.71.1) + BDS
1.26.70.3, Mac M4 Pro, both locales
walked end to end without help, ~2.5 min per locale, re-run independently with the same 32 pages and counters.

**What it proves**: the P-Book pages as drawn (font, wrapping, cut-off text, `§` colours, button icons, raw keys),
the touch «Читать»/Read button, the item and block looks (P-Chest vs vanilla chest: inventory icons pixel-identical,
placed blocks ≈ identical), the tooltip name, the Member view, both languages. **Not yet**: regressions against
owner-approved goldens (none approved yet; `verify.py` exits 2), iPad/Windows layouts. Sound: *Filming* below.

**One-time setup (owner + agent, ~6 GB under the gitignored `artifacts/local/`)**
- Google's command-line SDK (no Android Studio), a portable JRE, emulator, platform-tools and the **Android 15 /
  API 35 `google_apis_playstore` arm64** image; `tools/client-emu/avd.sh create|start|adb` (serial `emulator-5570`,
  `hw.keyboard=yes` so the Mac keyboard types into the guest).
- **`-gpu software`** (SwiftShader/ANGLE → GLES 3.1). Bedrock needs GLES 3.1; on Apple Silicon `-gpu host` gives 3.0
  (black screen / Play may filter the device). `-feature GuestAngle` (GPU through Vulkan→Metal) is the faster
  untested alternative. Software rendering is fast enough for forms and **deterministic** (the same seed, position
  and camera give pixel-identical 3D crops).
- The owner signs in to Google Play, installs (buys, if needed — Android is a separate purchase) Minecraft, signs in
  to Microsoft in the game, and turns **auto-update off** for Minecraft on the AVD. Record `versionName`/
  `versionCode` (`adb shell dumpsys package com.mojang.minecraftpe`); the BDS must be exactly that build
  (`tools/playtest/.data-<version>` cache; `BDS_VERSION=<v> tools/playtest/start.sh` downloads it).
- Accounts: agents can drive a signed-in Play Store through adb — prefer dedicated Google/Microsoft accounts for the
  AVD, or at least Play's "require authentication for all purchases".

**A run**
1. `CLIENT_BDS_VERSION=<v> tools/client-emu/scene.sh start [Mac-LAN-IP]` — a fresh flat world with the production
   BP/RP in its own container `prankchest-x-codex-render`, NetherNet on TCP+UDP 19155, creative, cheats, joiners
   Operator. A **fresh world per locale**: the first-join book is given once per world.
2. In the game: select the language (Settings), then Play → Servers → My servers → the saved entry (Add Server with
   the Mac's LAN IP and 19155 the first time; LAN discovery doesn't cross the emulator NAT). Check its address
   against the scene's (the game hides it behind Show).
3. `python3 -B tools/client-emu/capture.py --serial emulator-5570 --vision <vision> --locale en_US|ru_RU
   --profile tools/client-emu/api35-<locale>.json --scene-ip <Mac-LAN-IP> --stage-chests --timeout 60
   --out <new dir>` — joins (accepts the "Trust and Join" prompt only for that exact endpoint), waits for the welcome
   chat line, taps Read, walks all 24 operator pages with every scroll position, places a P-Chest and a vanilla
   chest three blocks apart (scene console: `give`, `tp`), opens the chest check. `manifest.json` `complete: true`.
4. Save & Quit in the game, `scene.sh stop`. `tools/client-emu/audit.py` on both locales (raw keys, blank icons,
   text near the panel edges, chest crops) → exit 1 on a finding; `selftest.sh` checks the checker itself.

**Beta-flow rehearsal** (before the tester gets a build): `adb -s emulator-5570 push dist/<Name>-vX.Y.Z.mcaddon
/sdcard/Download/` → open it in the Files app → Minecraft imports it → a new world: creative, cheats OFF, the BP
activated (its RP comes along) → walk the tester's checklist as written (first-join item and operator view for the
host, a slash command typed in chat without cheats, the main feature end to end). This is the only automated proof for
a local world's host (bots join a dedicated server). The import stays on the AVD, and a changed build with the same
version is refused: give it a higher one, or, while nobody else has the build, delete it there first (Settings →
Storage, below) and then rehearse in NEW worlds: one that had the deleted build on may go on running it, and both show
the same number. What it looks like (V-Cams v0.1.0, retail 1.26.70.3, 2026-12-12): Files → «Open with Minecraft» → **Just
once** (never *Always*: a standing setting on the owner's AVD) → «Import started…»; the BP is listed under Behavior
packs → Available with its icon; *Activate* turns its RP on by itself; creative or an external BP → «You can't earn
achievements» → *Create anyway*. On the world's Resource packs page a tap near the top toggles «Shared packs» (that
world only).

**Rehearse the UPDATE too** (retail Android 26.70, verified 2026-12-18): make the tester's old world with the PREVIOUS
public file, then import the new one and follow the checklist's update steps as written. On 26.70 the import does NOT
replace the installed pack: both versions stay installed (Settings → Global Resources → My Packs lists both resource
packs; no screen shows a version number — only each pack's own description, so put the version there, §16; 26.71.1 has
a list with the numbers, see "All stored versions with their numbers" below), and a LOCAL world keeps the version it names — it opens on the old one with no
dialog, so a checklist step "check that the add-on is still active" passes on the OLD version and every later check
tests it. Verify the version INSIDE the world (a status command that prints it, a button only the new version has).
The switch that works, in the world's settings before Play, without opening the world in between:
1. Behavior packs → Active → the add-on → Remove → 'Hold on!' → 'Just continue' (a copy of the world exists).
2. Resource packs → Active → its RP → Remove. Refused while the old BP is active ('Required dependency — This pack is
   required by another pack that is applied, so it can't be removed.') — hence this order.
3. Behavior packs → Available: now two entries with the same name and icon. The arrow in each entry's row opens that
   pack's OWN description (seen 2026-12-18 with three versions installed) — with the version in the description it is
   the first cue. The old version (most likely the world's own copy — inferred, not proven) switches on silently and
   brings its old RP back; a newly added one asks 'Update world?' → 'Add the pack anyway' — the game's GENERIC warning
   for any pack newly added to a played world (`resourcePack.warning.add.*`), not a version check: a second new
   version asked it too. Activating it brings its own RP.
4. Resource packs → Active: exactly ONE RP of the add-on. Two of them (the new BP added while the old RP was still on,
   or the old BP switched on first and then removed — its RP stays) let the OLD RP's UI files win: here every custom
   picture form drew stripes and repeated its top rows under itself. Tell them apart by their descriptions, not by
   position; the game refuses to remove the RP the ACTIVE BP needs ('Required dependency'), so with the new BP on, the
   wrong one cannot be removed by mistake.
**Two versions active at once is the default accident** (retail Android 26.71.1 and BDS 1.26.71.1, verified 2026-12-21,
Prank Chest 0.4.0 + 0.5.1). Activating the new BP while the old one is still active is allowed ('Update world?' →
'Add the pack anyway'), nothing warns that it is the same add-on, and BOTH scripts run: the server logs
`Pack Stack - [00] … 0.5.1` / `[01] … 0.4.0`, both print their 'loaded' line, and one `/scriptevent` gets two answers.
They share the dynamic properties (same BP uuid) but not their memory, so each takes the other's change for a player's:
a P-Chest item that must change ONCE changed every 50 s until it was gone. Items/recipes come from the higher pack only
('already been overridden by a pack higher in the pack stack'), so the world looks healthy. Therefore:
- a script that changes the world needs the guard of §4, from the first release on;
- the update steps never say "the new version replaces the old one". Which one first?
  **Add-on items in the world → switch the new BP on first, then remove the old one.** A world loaded ONCE without the
  add-on loses its custom items for good, in inventories and in normal chests alike (BDS 1.26.71.1: a P-Chest item and
  a P-Book in a chest were gone, the diamond next to them stayed; retail 1.26.71.1: the hotbar was empty), and somebody
  always opens the world halfway.
  A pack with UI files or pictures → remove the old BP and RP first (above): an old RP left on top wins with its files.
  In both cases: don't open the world in between;
- with two RPs of one uuid the OLD one stays on top, and its text wins for every key both have. So never change what an
  existing lang key means: new text gets a new key. That goes for a correction too: an untrue sentence put right under its old key
  stays untrue in every world updated the usual way (we nearly shipped five, one of them untrue in seven translations only). Let a
  unit test hold every line in every language against every release tag, with a list "old key → new key" for the corrected ones and
  the exact new wording of those that only read better (a bare list of exempt keys would let through whatever they say later). And
  better never remove a key that a released BP uses: on a server that lists the old BP with the new RP its pages would show the
  bare key (a unit test compares with the release tags; we had dropped five). In a client's world that can't happen: the game keeps
  the RP that an active BP needs. Texts and languages only the new RP has do show, also for a guest of a server that lists both
  (retail 1.26.71.1);
- raise the versions of the MODULES too: of two packs whose script module has the same uuid and version BDS runs only
  one (1.26.71.1) — then nothing notices the other;
- test it with the real releases (`two_versions.mjs`: about 20 minutes per build, 7 with its cases side by side), also the way the README describes, where
  the world is never opened with both: the item changes exactly once, only
  one copy writes, the window comes to the right player, and a control case with two old releases still shows the defect.
  A trial build that somebody has is a release to them: tag it (locally) when it is handed out, and play the next one against that
  tag (`--trial=<tag>`). Its sheet says what to do with a world that has the first one;
- say "the one with the highest number", not "the new one": *Available* lists first the packs this world has used
  before, then the others in the order of their import (retail 1.26.71.1, three worlds, also after a restart of the
  game). So the new one is the LAST, and an old one with the same name stands above it; a pack you have just removed goes
  back to the top. It fooled us twice in our own rehearsals: check in the world which version runs. That needs the
  version in the pack's NAME (§16);
- a window that comes once can be closed by the game itself before anybody reads it: count it as read only after a
  second on the screen (else a chat line with the same content).
**A chat line that arrives while the client still shows its loading screen appears twice** (retail 1.26.71.1 joining a
server: `say` from the console and the game's own "server is slow" line too; the same line in a local world once). So a
doubled greeting two seconds after the spawn is the client, not the script — check with a counter in the script.
The pack info dialog ('Technical data') showed one stale cached record (an old version, one world's path) for every
entry of every world — useless for telling versions apart. **All stored versions with their numbers, and the way to
delete one:** the game's Settings → Storage → scroll down → Behavior packs / Resource packs → *Manage* (retail
1.26.71.1; the numbers stand at the right edge of each row). A game that has a build refuses another one with the same
version, so delete a rehearsal build there before the final file with that number is imported. Worlds that had a deleted
version on open as before, without a word about it.

**Reusing the kit from another repo or worktree** (one signed-in device for every add-on on this Mac):
- The SDK, JRE and the AVD `PrankChest_API35` (the owner's Google and Microsoft sign-ins, Minecraft
  1.26.71.1 = versionCode 972607101 since 2026-12-21, before that 1.26.70.3; auto-update off) live in `~/Dev/minecraft-prank-chest/docs/agents/tasks/2026-11-30-client-emulation/artifacts/local/`.
  Never move, copy or delete that folder: `avds/PrankChest_API35.ini` stores an absolute path, and losing it loses
  sign-ins only the owner can redo.
- From another repo: `CLIENT_EMU_LOCAL=<that dir>` (read by `avd.sh`), `PATH=$CLIENT_EMU_LOCAL/sdk/platform-tools:$PATH`
  (or `capture.py --adb …`), `--vision $CLIENT_EMU_LOCAL/vision` (compiled) and `PYTHONPATH=$CLIENT_EMU_LOCAL/pylibs`
  (Pillow for `audit.py`), `CLIENT_BDS_CACHE=~/Dev/minecraft-prank-chest/tools/playtest/.data-1.26.71.1` with
  `CLIENT_BDS_VERSION=1.26.71.1` (scripts and profiles that still pin 1.26.70.3: set the variables; 26.70 and 26.71
  are said to share network protocol 2259, so a 1.26.70.3 scene may still accept the 26.71 client — not tried).
- Updating the game on the AVD needs ~3.5 GB free on its data partition: `pm trim-caches 7G` clears only app caches.
- Keep the device name `PrankChest_API35` and the serial `emulator-5570` when copying the kit (a namespace replace
  would rename the device = a new AVD without sign-ins). Adapt per add-on: `scene.sh`'s base dir (the new repo's
  ignored `artifacts/local`), container name and labels (`<ns>-x-render`), the `[<Pascal>] vX loaded` log regex, the
  pack dir names. `capture.py`'s walk and `api35-*.json` are P-Book specific: write a new walk and recalibrate.
- The game's saved server entry "PrankRender" = `<Mac LAN IP>:19155`: keep port 19155 for any scene and it works as is
  (check the IP first: en0/en1 can change).
- One emulator and one scene port for all repos: hold the machine-wide lock `/tmp/bedrock-locks/emulator-5570`
  (atomic `mkdir`, owner + date inside) for the whole session, remove it after `scene.sh stop`, and leave the game as
  found (language, settings), at its title screen and **in the background** (`input keyevent KEYCODE_HOME`): in front, the
  idle title screen alone keeps seven of the Mac's twelve cores busy (software rendering), in the background a quarter of
  one. `am start -n com.mojang.minecraftpe/.MainActivity` brings it back as it was.
- Frames can show the owner's gamertag and chat: raw frames stay in the ignored `artifacts/local/`; commit only
  reviewed images ≤ 1 MB.

**Calibration facts (API 35 profile, 2400×1080, default touch layout and GUI scale)**
- Plain `adb shell input tap` is sometimes ignored: a stationary 145 ms swipe is a reliable touch.
- Back from the background the game can show a loading screen with per cent although it is still in the world: wait, it isn't a restart. On a server it
  is thrown out after some seconds in the background, and comes back into it by itself, about 20 s after it is in front again.
- Wait with a walk through the forms while the Mac is busy with something of its own (backup, looking through new videos): a swipe then counts as a tap, or one tap as two.
- For takes in the first person: whoever joins as an operator gets the add-on's book into the hand, and then a tap is a tap with the book (`clear` them
  first); the tip "Tap to open chat" stays in the picture until the chat has been opened once.
- **How long a warning has to be before somebody can step aside** (a small thing takes aim, then jumps; tried with the finger on the emulator, with scripted players on
  three versions, and in a model with a player's real acceleration): 7 ticks and 6 in the air were too short for everybody, 12 and 6 leave half a second to
  notice, network included, and need one step of 1.2 blocks to the side. Try it with "begins to move N ticks after the sign", not with "moves in the same tick".
- **A tap meets the block's touch box, not its picture.** A chest's is taller than it looks (about 0.95 blocks, the lid ends at
  0.875): a tap on the visible strip of the lid counts as the front face, and a carpet lands on the ground before the chest; a
  tap just above the visible upper edge puts it on the lid (1.26.71.1, sneaking, from two and three blocks). Write "aim at the
  very upper edge or a little above" into a tester's checklist.
- **An item with an `interact_button` covers a piece of the world.** Its button (ours says "Read") stands in the lower middle above
  the hotbar (x 1076 to 1325, y 810 to 908). A block behind it can't be tapped: the tap uses the item, and the P-Book opened where a
  chest check was meant. Look down until the block stands above the button, and say so in a tester's checklist.
- On a world's page *Resource packs* the tabs Active and Available stand lower than on *Behavior packs* (y ≈ 418, not 200), under the
  switch *Shared packs*. That switch is off in a new local world (1.26.71.1). Going by the game's own texts a guest is asked to
  download the packs all the same (`progressScreen.dialog.message.resourcePack.optional`, `.required` for the packs of an add-on,
  see `product_type` in §2) and must take them all when it is on (`.serverRequired`); not tried with a second
  device.
- In films of the emulator a darker blue shape with hard edges can flash in the sky for single frames. It is the game's own sky
  under software rendering, not an effect of yours: it is there too while nothing happens (2026-12-24: 4 of 44 films, in one of
  them from its second frame, before anybody touched the chest).
- Choosing a language by script: the OCR mixes Latin letters into Cyrillic (`Fоссия`), so fold the look-alikes before comparing, and
  scroll slowly by half a page (a longer swipe flings the row past the picture).
- The scripts that walked two trial builds (import, a new world, its packs, the book against the lang file, the chest check, the
  update of an old world) lie in `$CLIENT_EMU_LOCAL/walk/` with a README: made for one add-on's pages, a pattern for others.
- Inside a world Settings → Video shows the graphics modes (Simple, Fancy, Vibrant Visuals, Ray Traced) grey while "In-game
  graphics mode switching" is off: they are chosen from the main menu. A checklist that sends a tester there from inside the
  world leads to buttons that can't be pressed (1.26.71.1). **On this AVD Vibrant Visuals and Ray Traced are grey in the main
  menu too** (software rendering): how a pack looks with them can only be seen on a real device.
- Scroll a settings page along its empty right edge (x 2368 of 2400): a swipe that begins on a slider moves the slider.
- In the list of worlds a tap on a world's card starts it at once; the pencil beside it opens its settings. Android's Back key
  (`input keyevent 4`) leaves those settings where a tap on the arrow at the top doesn't always. The list itself begins
  with other people's worlds in the same network ("LAN world"): look for your own by name, never tap the first.
- The recipe list of a crafting table is sorted anew after every craft (what can be made comes first): look again before the
  next tap instead of repeating the old place.
- Typing into the chat: tap the text field first. `input text` into the chat opened by its button but not focused
  loses letters (`/vcams:exit` arrived as `/vcam:exit`).
- The touch joystick ignores `input motionevent DOWN/MOVE/UP`; a long `input swipe` from the stick's centre moves the
  player (creative flight: `input swipe 360 595 360 380 7000` ≈ 50+ blocks). A double tap (to fly): two
  `input swipe x y x y 70` started 180 ms apart in one `adb shell` (`… 70 & sleep 0.18; input swipe … 70; wait`).
- Vision misreads the pixel font ("fiead" = Read, "What becones what", Р/P homoglyphs, a dropped first dot in
  `prankchest.item…`): navigation matches fuzzily inside calibrated rectangles and locates short section labels by
  their neighbours (160 px row pitch); expected-text checks normalise the same way in Python and Swift.
- Frames of the same page differ between runs where the **translucent panel** shows the world (sky colour = time of
  day: freeze `time`/`dodaylightcycle` at scene start before taking goldens), where the touch **focus highlight**
  sits, and in **intermediate scroll positions** (swipe end varies): compare first/last viewports or align them, and
  mask the focus.
- 1.26.70 warns "IP prefixes in server-udp-ports are deprecated" (still works); the Mac's LAN interface can move
  between en0 and en1 — pass `--scene-ip` explicitly.
- Member view: `scene.sh console 'deop @p'` on the disposable world (restore with `op @p`).
- **The client caches the server's RP by uuid + version**: a lang fix under the same version shows the OLD texts.
  `scene.sh` therefore versions the scene packs by content (`packs 0.5.<n>`; `SCENE_PACK_PATCH=<n>|keep`). The same
  trap hits any device re-joining a test server after a text change — bump the version.
- `SCENE_OLD_RP=<release tag> scene.sh start` lists that release's RP above the new one: a world after the usual update,
  where the old texts win ("two RPs of one uuid" above). Walk the pages once in it before a release that corrects texts.
- A scene restarted under a connected client → every re-join fails ("Multiplayer connection failed (NetherNet)")
  until the game is restarted (`am force-stop com.mojang.minecraftpe`, `am start -n
  com.mojang.minecraftpe/.MainActivity`). Return to the title screen before a force-stop, or a language change is
  lost. More quirks: `tools/client-emu/SCENE.md`.
- **"Failed to login" on the title screen** (three times on 2026-12-30): the game had been started in the same moment as a server, and the busy computer let
  its sign-in run out. Start the server first, then the game. The cure: close the message, one tap on *Sign In*; the account is still known, nothing has
  to be typed. (If it ever asks for a password or a code, that is the owner's part.)
- **Guard the taps of a script that walks through menus** (2026-12-29, a loaded Mac; two wrong taps in one night, nothing bought, nothing
  joined). A list that still glides puts another button under the finger: "Settings" became "Choose a Realm Server". A question that
  has closed by itself leaves the title screen under it, and there the tap for its "Cancel" is *Marketplace*. So: (1) before a tap in a list
  read the screen twice until both readings agree (`still()`); (2) read every screen for the words of the shop and of the Realms list
  and stop there, whatever the script was about to do; (3) a word proves a screen only at its place ("Marketplace" is a button of the
  title screen *and* the heading of the shop); (4) never let a second script start after one that stopped (`&&`).
- **On a busy computer a tap gets lost, and a swipe can count as a tap** (scrolling a page of the P-Book switched the P-Shuffler off).
  After every switch, choice or tap that matters read the screen again and look whether it did what it should; read the state of
  the switches at the end of a walk too.
- **An iPad's proportions without an iPad:** stop the game, `adb shell wm size 1640x2360`, `wm density 264`, start it again;
  afterwards `wm size reset`, `wm density reset`. Forms of server-ui keep their rows and buttons (Pocket layout), only bigger; the HUD
  and the player's inventory move, so coordinates have to be read anew. It shows how things are laid out, not how a real iPad feels.
- **Fonts in forms**: one glyph outside the pixel font (• → ✔ ✓ ▪ ► Ù Ò Ì ș ț …) switches the whole body or button to a
  thin non-pixel font. Use `∙` (+ U+00A0) for bullets, `»` for arrows; the full list of what stays pixel is in §5.
- **Filming**: `adb shell wm size 540x1200` (a quarter of the pixels, the game renders much more smoothly), `wm size reset`
  afterwards. `player.camera.setCamera("minecraft:free")` for the picture; a hidden HUD also takes away the touch controls,
  so the player can't turn. A swipe from the bottom edge is Android's home gesture. On a carpet teleport to y + 0.1, not
  into it.
- **The chest window**: the layout "Pocket" shows as many columns as fit (6 at 2400×1080, six rows in sight: the first 36
  slots of a double chest; 8 at 1200×540), "Classic" 9. Chat and action bar can't be seen while a window is open; the lines
  are there right after it closes.
- *My servers* stands at the very end of the list under Play → Servers: about 45 swipes along the right edge. The list grows
  while it loads, so the end may move away: swipe on until the button is there. Look at a screenshot, the text recognition
  misreads the names.
- **Films with the game's sound** (2026-12-30, API 35 Play image, retail 1.26.71.1): `tools/client-emu/record.py start|stop` works
  Android's own recorder (quick settings, second page, tile "Screen record" → "A single app", switch "Record audio" on, "Start
  recording", Minecraft; the same tile ends it; the film lies in `/sdcard/Movies`). Only the game is in the picture (2400×1080, about
  20 pictures a second), its sound beside it without a gap (AAC mono, 43 packets a second) and in step: the lid starts at 9.7 s, its
  creak at 9.78 s. `adb shell screenrecord` writes no sound; `adb emu screenrecord start` 3 packets a second instead of 43, useless.
  - The quick settings bring up the pause menu: tap "Resume Game", then play. The switch for the sound is off again every time.
  - Music to 0 % and Global up in the game's audio settings for the takes, and back afterwards. A bite then peaks at −11 dB, a chest
    at −17, a quiet creak at −27: raise them cut by cut, and fade 10 ms at every cut. In ffmpeg `-ac 2` makes one channel 3 dB quieter;
    `pan=stereo|c0=c0|c1=c0` doesn't.
  - Take everything twice: the first take has "… joined the game" and "New recipe unlocked!" in it.
  - The recorder writes a picture only when something has changed. A cut that begins while the picture stands still has no picture until
    the next change, and the sound runs ahead: let ffmpeg read from about 8 s before the cut and trim (`-ss` early, then `fps=30,trim=…`).
- **Timing from a screen recording**: on this AVD `adb shell screenrecord` delivers frames in pairs about every 0.2 s
  (5 Hz), so a latency read from it carries ±0.2 s ("tap → toast 0.45–0.50 s" was really 0.24–0.65 s, and "slower than
  on BDS" could not be shown); a burst of full-resolution screencaps gives one frame per ~0.45 s. State the precision
  with every number; for a real measure use the server log's ticks or a faster capture.

**Calibrating a picture the add-on computes against the client's screen** (a raycast photo, a map, any
reconstruction; learned in two colour rounds, 2026-12):
- **Measure per pose, never by eye.** Put the client at a known pose (a teleport with a rotation; time and weather
  fixed and SETTLED — after `/weather` the sky light settles in ~5 s, the sky colour ~30 s later; video settings read
  and recorded), take the screenshot, and shoot the add-on's frame at the same pose through the real shutter. Dump the
  raw frame from the world store BEFORE it is developed and develop it outside the game (node) with the old and the new
  code: before and after are then the same rays on the same screenshot (check once that the game's own development
  equals node's, code for code). Map each picture pixel into the screenshot by the window's pinhole (f = (H/2) /
  tan(vfov/2)) plus the eye-height parallax (a script's head location can sit 0.10 below the first-person eye), mask
  the HUD, compare in CIELAB ΔE76 per pixel, and report each number beside its floor: the game's own colours quantized
  to the picture's levels. A band whose game value sits on a level midpoint is a tie, not an error.
- **Vary what the game varies.** One pose hides view-dependent effects: the game took one equal amount off its whole
  sky the nearer the view faced the sun (the view offset), so a sky fitted to one sun-facing view came out too dark
  and saturated with the sun behind the camera. Sweep the time of day, the weather, the angle to the sun, the zoom, the
  height and the distance; settle a doubt with the same scene from two directions.
- **One model per phenomenon**, each fitted on its own samples: sky brightness by time, the view offset, fog by
  distance and weather, light by time and weather, a texture factor per material, a shade per face. Keep the samples
  in a test file that recomputes every constant. Colour keys tuned per pose hide the error and break the next view.
- **Check the seams after a merge.** Each branch passed alone, but one branch's rain fog greyed the other's leaf
  picks at a distance, and a tint factor right in rain was wrong at dusk until a light model existed. Re-walk the
  merged tree on the client, and have a skeptic re-measure the walk with its own masks: it corrected a baseline the
  walker under-counted and found a low moon cut by a haze band the walker's pixel set left out.

**Found by it in v0.5** (not visible to any headless layer): the vanilla `/give` receipt shows the raw key
`prankchest.item.prank_chest` (the server builds that text with its own names and has no RP lang; fix: use the English
name itself, e.g. `P-Chest`, as the item's name key and translate that key in the RP), grey/green captions on the light preset buttons (1.4–1.8:1), dark ore colours on the
translucent panel, a colour leaking into the next line (a `§a` line joined with a bare `\n`), the chat-mute icon used
as "sound off", the font switch above, a "·" separator that looked like a minus at a line start.

Use it before a release and after a game update — for a visual add-on at every milestone (§1). It needs the owner's
signed-in AVD and a version-matched BDS; one session at a time (one emulator, one scene port).

**On a Realm** (tried 2026-12-21/22 on the owner's Realm 26.71.1 with the retail client 1.26.71.1 in the emulator, one run
per case). Ask the owner first: the test takes the place of the Realm's world for a while and throws out whoever plays.
- Scripts, forms, world properties and commands with `cheatsRequired: false` work there, with cheats off too. The owner
  is an Operator.
- **The Realm's screens know only the newest version of a pack that this device has.** An older one that is on there is
  invisible and works all the same: the hub says "Active packs (0)", *Edit world* "No active behavior packs". What is
  really on: *Saves* → *Save active world*, expand that save (packs by name), and the add-on's own status command. The
  settings of a local world list every version.
- **Update in place:** *Realm Hub* → *World* → *Edit world* → *Behavior packs* → *Available* → *Activate* → "Add the pack
  anyway" → back → *Save changes*. The new version replaces the old one together with its resource pack; there is nothing
  to remove; items, world properties and running timers stay. *Save changes* soon after leaving the world can fail
  ("There was a problem"): the change stays on the screen, save again.
- **Don't *Save changes* while a pack is hidden like that**, unless you have just activated its new version: by a report
  (REALMS-14390) the list as shown is what gets saved, and the hidden pack is really gone; a world loaded without its
  behavior pack loses the custom items. The question comes up after merely looking through the tabs: *Discard changes*.
- *Replace World* with a world that has **both** versions on: only the upper behavior pack runs, but with the *old*
  resource pack, so every new text shows as its raw key. Repair: remove the pack and activate it again in one visit, then
  save (the resource pack alone is refused: "Required dependency"). On a dedicated server with both resource packs on (one
  uuid, old above new) a guest gets the texts of both.
- **After *Replace World* make sure that you are in the new world.** The hub showed it at once, but a session one minute
  after the last one still ran in the world from before: a counter that starts at 0 with every load of the scripts had
  gone on, and a line due once per world didn't come. Wait a few minutes (three were enough) and look for something that
  only the new world has.
- **The way there and back:** *Save active world* and three dots → *Download World* (don't open that copy) → pictures of
  every settings page → *Replace World* with the test world → test → *Saves* → *Manual* → that save → *Restore* → compare
  every page. *Restore* brought back the world and its packs and switched **Shared packs off** (REALMS-13820 reports other
  options too). Switch it on again in the same save that activates a pack's new version, not alone (see above). The card
  in the list of Realms keeps the test world's name for a while.
- Not checked: a second player, a joiner without the pack while *Shared packs* is off, consoles.

## 16. The final human check (beta tester)

What the rendering client (§15) doesn't cover: sounds' loudness, "feels right", the iPad/Windows layouts — and a
last look at the pages on the tester's own device. Write it as a 5–10 minute checklist in the tester's language (`docs/v0.5-BETA-TEST-ru.md`): what to
tap, what should happen, "send OK or the item number + a screenshot". Ship it as a GitHub **pre-release**
(`vX.Y.Z-beta`) so the tester installs from a link.

Device notes:
- iOS import = Safari download → Files → Share → Minecraft (tapping the file only previews it; More if Minecraft isn't
  in the Share sheet).
- Gmail: the API accepts a `.mcaddon` attachment, then mailer-daemon bounces it within seconds ("executables and
  archives"; renaming doesn't help, Gmail looks inside the zip) — check for a bounce, send the public asset link instead
  (`https://github.com/<owner>/<repo>/releases/download/v<ver>/<Name>-v<ver>.mcaddon`). The tester's address is personal
  data: project memory only, never the repo or the skill. Every send needs the owner's OK.
- A build for one tester that isn't published: a Google Drive file, uploaded as `application/x-mcaddon`, open to anyone who has
  the link (ask the owner first), sent as `https://drive.usercontent.google.com/download?id=<id>`: it downloads at once, without
  the Drive app. Shared with the tester's account only it failed: a browser without that account gets a sign-in page or a 401.
  Try the link without cookies (`curl -L`, compare the sha256) before it goes out.
- A mail sent through the Gmail connector gets every link wrapped, a plain address too: Google's page «Уведомление о
  переадресации» comes first, also days later, and one more tap leads on. Say so in the first step. Make a draft, read it back,
  follow its links down to the file (checksum), then send it.
- Take Russian UI names from Mojang's `ru_RU.lang` (the BDS cache's vanilla lang), never translate them yourself:
  behavior packs = «Наборы параметров» (not «Наборы параметров поведения»), «Доступные/Активные наборы параметров»,
  «Наборы ресурсов», «Настройки мира», «Активировать», «Режим игры по умолчанию» («Выживание», «Творческий»),
  Settings → «Хранилище»; import toasts «Импорт запущен...», «Успешный импорт: «%s»»; «Не удалось
  импортировать «%s»» + «Обнаружен дубликат набора» = already installed.
- **Then confirm every quoted label on the rendering client in that language (§15's rehearsal) and quote the SCREEN
  where it differs**: the client ships its own strings for its newer screens, and the BDS lang does not have them.
  Retail 26.70 in Russian: the main menu says «Начать» (menu.play; «Играть» is menu.playNow — no main-menu button);
  the world editor «ИЗМЕНИТЬ МИР» with «НАЧАТЬ»; the copy is «Общие» → scroll down → «Управление файлами» →
  «Дублировать мир» (the lang's gui.copyWorld: «Копировать мир») right beside a red «Удалить мир», the copy is named
  «<name> (1)» and listed FIRST (say which one to keep working with); the pack removal warning «Подождите!» (the lang:
  «Стой!»; in English 'Hold on!', the lang 'Wait!'); pack lists «Активные» / «Доступные», buttons «Удалить» /
  «Включить» (the lang has «Активировать»); 'Required dependency' is in no lang. Where the tester's game version
  differs from the rehearsed one, give both words.
- **Updating a local world** to a higher version (verified on retail 26.70; §15 has the whole order): the import adds
  the new version beside the old one and the world stays on the old one, so the checklist must switch the world by
  hand in its settings, in the order of §15 — an add-on with items of its own and only texts in its RP: the new BP on
  first ('Update world?' → 'Add the pack anyway'), then the old one off; one with UI files or pictures: the old BP, then
  its RP, then the new BP, exactly one RP — without opening the world in between, and then check the version INSIDE the world (a status command, a button
  only the new version has, a picture without stripes). Ask the tester for that version line, not "was the add-on
  still active?" (the old one is). Warn what two RPs look like.
- **Put the version in both manifests' `header.description`** (e.g. `"<Name> 1.2.3 — …"`): after the import a world's
  pack list shows two entries with the same name and icon, and the arrow in each entry's row opens that pack's own
  description — seen on retail 26.70 (2026-12-18, three versions installed: the new text on the new version's entries,
  the old text on the others, in a world's Active and Available lists and under each name in Global Resources). In a
  world's settings nothing else tells versions apart (the 'Technical data' dialog shows one stale record per pack), except
  the NAME, if the version stands in it too (Prank Chest 0.5.2 does that: visible without opening anything): make
  it the checklist's FIRST cue and keep the 'Update world?' question and the check inside the world as the second.
  Versions whose descriptions name no version cannot be told from one another there.
- **Walk every step from the state the previous step leaves — the touch Sneak button is a TOGGLE.** A step "take one
  shot, then Sneak + Use for the menu" failed on touch: the action left a mode on (a raised device), the Sneak tap
  ended the mode and left the player crouched, and the next Use started the mode again instead of opening the menu —
  the checklist then read that as a failed update and sent the tester back to redo the pack switch. A review found it
  in the code and the rehearsal reproduced it tap for tap; while the mode locks Sneak, the first tap may not even show
  (1 of 4 did). Teach one exit that always works (Jump), give the way to the menu from ANY state (mode off, standing,
  Sneak, Use), and never let a secondary check (a button that exists only with data) send the tester back to a risky
  step: the version line decides.
- Checklist facts: enabling the BP enables the RP it depends on; a world with an add-on warns that achievements will be
  off (confirm; with creative, cheats or a flat world always, for the add-on alone see `metadata` in §2); a same-version build cannot be re-imported («Обнаружен дубликат набора»): ship a higher version (26.70's
  Settings → «Хранилище» opened no pack list to delete from; 26.71.1's does, §15); ask the tester for the version at the bottom of
  the main screen ("26.70" for 1.26.70.x).

## 17. Multi-agent workflows that paid off

- **API audit** for a Script API upgrade: auditors per area (main code / tests / lifecycle & execution contexts) →
  each finding independently verified against both typings files, plus "what did the auditor miss" → reference
  agents for new APIs (exact signatures with typings line numbers) and for item JSON / texture paths (verified
  against bedrock-samples).
- **Code review** after a feature: angles core logic / forms+commands / pure modules+texts / **secrecy** (can a
  non-operator learn or change anything?) / **spec-based tests** (an agent writes tests from the spec without reading
  the implementation) → an adversarial verifier per angle ("try to refute; default to not real").
- **Test-coverage review** of the automation itself: "which checklist sub-points are not covered" + "which checks
  could pass while the behaviour is broken" (vacuous checks: loose text matches, units ignored, answers consumed by
  the wrong form, state leaking between tests, silent skips) → verified → all fixed. **A check that something did NOT
  happen needs one that something did:** "no normal chest dropped" also holds when nothing dropped at all, "the guest
  changed nothing" when the command never ran, "the line came" when its number is missing. Assert the count, the return
  value and the argument too. The cheapest proof is a copy of the source with the guard broken: the test must fail there.
  A check that takes two answers ("8 min" or "7 min", as the clock runs) misses what lies between them, here which way it is
  rounded: choose the input so that only one answer is right.
- **Research + empirical verify** against a live server (two agents, unique bot names, no restarts).
- **Another agent (Codex) as executor** for a research/experiment task: a task folder with BRIEF / STATUS /
  FINDINGS / QUESTIONS (`docs/agents/PROTOCOL.md`), its own branch, owner-only steps (purchases, sign-ins) asked in
  QUESTIONS and stopped on; Claude reviews by **re-running** the key evidence and has a fresh agent look at the raw
  output (here: all 69 screenshots, measured) — it found five more issues than the executor's report.
- **Release-time lenses** (read-only, in parallel, then one adversarial verifier per lens). Before a beta: version
  consistency (manifests, BP→RP dependency, `VERSION`, `package.json`, README links, release-note claims vs code, no
  links to renamed docs, `unzip -l` of the dist = the src packs); the tester checklist (every quoted UI string found
  word for word in the RP lang or the vanilla lang, every step doable as written); the store page vs the code and the
  store's policies; release hygiene (no debug command, no test switches, permission levels, no API above the declared
  version). After a fix commit: platform correctness, test validity (would each new test fail on the parent commit?),
  docs accuracy.
- **Let strangers read the pictures of a finished walk.** Write down every claim you want to make about it ("no heart lost", "nothing
  cut off", "the settings stayed") with the names of its pictures. Readers who don't know the project (an agent type that isn't
  given the project's notes) say for each: supported, unclear, contradicted, and what else looks odd; then somebody who knows the
  code and the decisions settles every objection. Prank Chest 0.6.1: 34 claims, 4 readers, 2 judges, 24 minutes. No claim about the
  game fell, but they saw what nobody who knew the book had seen in three versions: two icons that look the wrong way round, a
  table without the most ordinary tool, a sentence that is only half true. And they show which pictures are missing: film a tap
  (a window alone doesn't say what was tapped), photograph the settings before an update as well as after it.
- **Let readers who have never heard of the add-on read its store page**, the short line, the changelog and the pictures, also at the size
  of a thumbnail, before the owner sees them (the same kind of agent; one reads as a player of thirteen, one as a parent, one as somebody
  who has seen hundreds of such pages): what do you think it does, where did you stop, what would you still have to know? Prank Chest
  0.6.3: all three stumbled over the same gap (the page named a switch for two chests and was silent about the third, the one that destroys
  things), and the cover picture, sixteen items before and after, was "two grey boxes with coloured dots" when small; now it has eight.
  Then hold every new sentence against the code once more: a nicer wording of ours said something untrue. **Write a second, shorter edition and
  let three new readers choose:** all three took the short one (1,117 words against 1,418), and all three wanted what decides for or
  against the download (game version, who has to install it, achievements, where it hasn't been tested) before the features.
- **Review the fix passes too.** A fix pass after an adversarial review is new code with new seams: give it a short
  review of its own, or at least a seam check after the merge, before it is trusted. Two unreviewed fix passes of one
  round combined into a regression neither branch could show; the integrator's seam check and the merged tree's
  review found it, a round later than a review of each pass would have.
- Rules: reviewers are read-only and must not use Docker while a run uses the container; give them the exact files
  and typings paths; record what was dropped. Every reviewer prompt carries the facts already verified and the owner's
  decisions (do not re-litigate), the read-only rules and why (other sessions own Docker and the emulator), a severity
  scale tied to player impact, and "an empty list is fine".
- **Ready-made Workflow scripts** for these recipes ship with the skill (`assets/workflows/`, installed in
  `~/.claude/workflows/`): `addon-research-verify`, `addon-design-critique`, `addon-api-audit`,
  `addon-feature-review`, `addon-change-review`, `addon-test-coverage-review`, `addon-prerelease-review` (their README:
  args, agent counts, return shapes).
- **The protocol for several agents and add-ons on one Mac** (`AGENTS.md` + `docs/agents/PROTOCOL.md`; the kit is the
  skill's `assets/agents/`, `new_addon.py` writes it into a new repo): roles, one folder per task (BRIEF, STATUS with
  front matter, QUESTIONS with options + a recommendation + a default, FINDINGS, `artifacts/local/` gitignored),
  executors in their own worktree and branch, owner-only steps asked and stopped on, the owner's answers quoted word
  for word (no agent's message counts as approval), shared files changed only as proposals unless the brief allows,
  Claude never polls. Shared resources: each project its own containers (`<ns>-bds`, `<ns>-play`, `<ns>-x-*`) and E2E
  bot port (Prank Chest UDP 19140; experiments 19150–19199); LAN play (TCP+UDP 19132) and the emulator with its scene
  port 19155 are Mac-wide, one user at a time (locks in `/tmp/bedrock-locks/`); never stop another project's
  containers. NetherNet works on any port as long as `server-port`, `server-udp-ports=<LAN IP>:<p>:<p>` and the
  published TCP+UDP ports match (verified with the scene on 19155).

## 18. Build, versioning, release, store

- `tools/build-mcaddon.sh`: zips `PrankChest_BP` + `PrankChest_RP` into `dist/<Name>-v<ver>.mcaddon`, removes
  `.DS_Store`, `chmod u=rwX,go=rX` (BDS on Linux runs as another user), checks version consistency and refuses a
  same-version rebuild of changed sources once any tag names that version — `vX.Y.Z` or a pre-release `vX.Y.Z-beta`
  (`--force` for local experiments only). It also refuses outside a git repository (the guard needs the tags),
  without both pack icons, and with scaffold placeholders left in the manifests or README. The same sources give the same
  file, byte for byte: every entry is dated by the last commit that touched `src/` and packed in a fixed order. Before that
  a second `npm run build` quietly put a file with another checksum in the place of the one that had been tested.
- Semantic versions; bump everywhere at once; release notes `docs/vX.Y.Z-RN.md` (what changed, tests run, what is
  still unverified). After a bump build once in a throwaway clone, also when no file is wanted yet: the guard knows every
  form of the number, a search for `0.6.1` missed `[0, 6, 1]` in the README's lines for a server. Then tag that clone as
  released (`git tag v0.6.2-beta`) and run the unit tests in it: those that compare with the releases now meet this version among them.
  A check of ours, "differs from what every release said", was right until that day and would have failed on it.
- **A trial build that goes public later**, when `src/` already is the next version (0.6.1, 2026-12-24): put a commit with documents
  only on top of the source of that build, see that a build from there gives the very file, tag it `vX.Y.Z-beta`, push nothing but the
  tag, merge the commit into the branch. From then on the texts of the trial are a release for the unit tests as well: what has
  only been reworded since goes into `reworded.json` in the same step. Read what the tag makes public first, every commit since
  the last one that was pushed: names, addresses, files deleted long ago. The README at that tag names the beta's own page: "latest
  release" and the store still have the version before (ours sent people there until a reviewer followed it). On the branch it stays
  as the release will need it.
- GitHub release with the `.mcaddon` attached (pre-release for betas, "Latest" for releases); editing public release
  text needs the owner's OK.
- **Rehearse the release itself, with things going wrong**: a script with the steps `check | push | merge | tag | publish | verify`, run on
  clones whose `origin` is a bare copy of the repository, with stand-ins for `gh` and `curl` first in `PATH` that keep a little GitHub of
  their own. The rehearsal in which all goes well found one fault ("main has moved": it had, by the script's own merge). Then somebody
  was asked to imagine that the day had gone wrong and to say why: after a failure in the middle our script had no way on, while the README
  on `main` already named a file nobody could download. So: one public act per step; each step looks at what is done and may be called
  again; `check` also wants the finished server set for exactly these sources; `verify` fetches the file as a player does, without a login,
  from the release called Latest, and sees that the older releases are as they were. Now 24 days are rehearsed: a push refused, a draft
  left behind, the answer lost, `main` moved by somebody else, a server set not finished, …
- **Pictures on a store page have addresses of their own.** While the new version waits for its review the gallery holds the old and the new
  pictures, some under the same file name; MCPEDL doesn't copy them, it shows them straight from CurseForge's addresses. So keep a list of
  the old addresses and refuse them, compare what lies behind every address in the page with the file it should be, and delete old
  pictures only when MCPEDL shows the new page (0.6.3: file and gallery within minutes, the description six and a half hours after the last
  change). It lists every picture that isn't in the text once more below it, under "Images". Delete one picture first and ask its address
  again, also at a CDN server that can't have it in its cache (`curl --resolve`, the server's address from a DNS answer for another
  country): ours went on answering, so nothing broke. Several at once: the console said "There was an error when deleting the image" when
  all seven were gone; believe the gallery after a reload. MCPEDL reads the gallery within two minutes of a change, and after many
  changes at once an older reading may be written last: ours listed two of the deleted pictures, a quarter of an hour later four. One
  saved change while nothing else goes on puts it right (swap the last two pictures, two minutes later swap them back); a star taken off
  and put on again did nothing.
- Store kit (`store/curseforge/`): description (English, with the list of in-game languages; the owner's choice of
  2026-12-21), summary, changelog per version, upload checklist,
  images rendered from HTML with headless Chrome (avatar 400×400, banner 720×340), screenshot to-do. Keep the
  disclaimer "NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT." and a contact.
- **Channels:** CurseForge (Minecraft Bedrock → Addons) syncs to MCPEDL; the Marketplace is partners-only; Planet
  Minecraft optional. CurseForge form: name without "Minecraft"/"addon"/a version; summary = one sentence; description
  in Markdown, English first; avatar PNG (not webp); **Project Distribution ON** (else no MCPEDL), **Experimental
  OFF** (else no search, no sync); file Release Type Beta during the beta, Supported Versions = what was tested; the
  720×340 banner's image title exactly "MCPEDL" (only the first 20 images reach MCPEDL); label infographics
  "Illustration, not a game screenshot"; an AI-made showcase picture needs a note when it may mislead (the rule doesn't
  name the avatar); no external download links, and links to GitHub only at the bottom of the description. While
  a new file waits for moderation the page still offers the old one. New features get one temporary first line that is true before and
  after the approval ("… come with 0.6.3. If the newest file here is still 0.5.2, 0.6.3 is being reviewed."), and that also says how to use the
  version that downloads meanwhile, where the new text no longer fits it (0.5.2 has no Take button). The new summary goes up only after the
  approval: the search shows it while the old file downloads. Every switch and sound has to be named on the page: by the Code and
  File Safety Policy (§6) features nobody declared can be a reason to refuse a file. (Prank Chest:
  the first file waited about 3 days, the update 5 minutes. MCPEDL had the new file minutes later and shows its changelog
  as "Latest changes", so write that for players; its description still was the old one that night.) The moderation risk
  is the Anti-Griefing rule: present destructive features as opt-in for your own world. Rejected → fix and resubmit,
  never delete and re-upload.
- GitHub `/releases/latest` skips pre-releases: during a beta link the `vX.Y.Z-beta` tag.
- **The player README:** a "Read this first" warning for irreversible effects; install per platform (Windows/Android/
  ChromeOS open the file; iOS Safari → Files → Share → Minecraft; consoles join a host or a Realm; on a
  Realm activate it right there in *Edit world* and switch *Shared packs* on (§15); BDS: packs into
  `development_behavior_packs/` and `resource_packs/`, uuids and versions in `world_*_packs.json`,
  `texturepack-required=true`); achievements are off in add-on worlds; uninstall (deactivating the BP removes the
  custom items from inventories and chests, for good at the first load without it); upgrade notes name any cleanup of old versions (e.g. `/kill @e[type=<ns>:…]`).

## 19. Git and project hygiene

- Feature branches (`feat/…`, `fix/…`, `docs/…`), never commit to `main`; merge only after the in-game check passes.
- Atomic commits with clear messages; **sign off every commit** (`git commit -s`); merges `--no-ff --signoff`.
- CLAUDE.md updated with every code change; QUESTIONS.md holds the in-game checklist and the owner's answers.
- `.gitignore`: `node_modules/`, `dist/`, `*.mcaddon`, logs; the BDS data dirs (`tests/e2e/.data-*`,
  `tools/playtest/.data-*`, ~300 MB each), `.build/`, locks and `docs/agents/tasks/*/artifacts/local/` stay out of git.
- **The owner's conventions live in the repo, not in memory:** Claude Code's auto-memory is per project folder, so a
  new repo starts without it. The scaffolded CLAUDE.md carries the conventions (language, sign-off, what needs an OK,
  releases); copy the facts a new add-on inherits into its CLAUDE.md.
- **A parallel session gets its own worktree:** `git worktree add -b fix/<x> ../<repo>-fix origin/<base>`, then
  APFS-clone (`cp -cR`: seconds, no downloads) `node_modules`, `tests/e2e/bot/node_modules` and `tests/e2e/.data-<v>`
  into it; for the emulator kit point `CLIENT_EMU_LOCAL` / `CLIENT_BDS_CACHE` at the main checkout. Worktrees of one
  repo share its container names: an ordinary `run.sh` and `all.mjs` run in one checkout at a time, runs with a name of their
  own (`E2E_RUN=<name>`) beside them. `git worktree remove` after merging.
- **Test what you are about to commit, not what lies in the folder**: `git checkout-index -a --prefix=<empty folder>/` writes out
  exactly the staged state; `node_modules` as a link beside it, and `npm test` there. A forgotten `git add` shows up at once.
- **One canonical copy of this playbook:** the skill's `references/pipeline.md`. Each add-on keeps its own facts in
  its CLAUDE.md and links the skill; a generic lesson found in any repo goes into the skill in the same session (and
  into Prank Chest's `docs/ADDON-PIPELINE.md` while that mirror exists). The skill's sync script refreshes templates
  and examples from a repo and refuses to overwrite a playbook copy that is newer than the one it would copy.

## 20. Gotchas (the long list)
- **A double chest's half can read as single right after its chunk was loaded**, for a tick even with everything beside it there
  (§3). Prank Chest believed one look for five versions: whoever came back from far away found things made worse a second time,
  one return in twenty. No test had it, since no test went far away with an animal in the chunk. **The general rule** for anything
  that spans or links blocks (double chests, multi-block machines, block-to-block links such as a camera and its monitor): never act
  on a size or shape change, or a "gone" reading, while a neighbour's chunk is unloaded (`dimension.getBlock` → undefined), nor on
  the first look after that: only if it stays like that for a second, unless an event has told you (broken, blown up, pushed). In E2E
  let players leave, wait until the chunks are gone (`getBlock` undefined), come back, with an armor stand in every chunk and one
  thing for each of the 20 ticks a slow poll can fall on.
- Same-version re-import is ignored by the game → always bump (a build that only the rehearsal device has can be deleted
  there instead, §15); a LAN server mounting `src/` live hands every device
  one version too.
- `/reload` can't load a newly added script file; command parameters can't change on reload → restart.
- Editing `run.sh` / `start.sh` while they run breaks the run.
- **No `… | grep -q` in a script with `set -o pipefail`:** grep stops at the match, the writer before it gets a broken pipe, and the
  whole pipe counts as "not found", although the line is there. It happens only when a lot follows the match: `run.sh` missed the
  server's answer, played the tests six times and said "never acknowledged" (December 2026). Write `grep -q … <(command)`
  (tried with the Mac's grep and GNU grep 3.11, bash 3.2 and 5).
- **`a && b` on a line of its own doesn't stop a script with `set -e` when `a` fails** (a failed build was taken for a good one that way, 2026-12-30): one
  command to a line.
- **A hidden timer looks like a fault.** Our biting chest left everybody alone for 5 to 20 minutes after a bite. Every test knew that rule and passed, and the
  owner wrote "it works badly, and not always": of the goes at one chest 1 % met a bite (2026-12-30). What people see must decide. And measure what they
  meet, not only whether the rule is kept: let some hundred players of every kind (tries one thing over and over, comes by now and then, sorts,
  two at once, a wall of twenty …) play the real scripts in the model of the game, and count how often the promised thing happens.
- A server that starts in ten seconds needs over a minute while other servers and an emulator are busy. Wait for five, but end at once
  when the server has died.
- A released version for a comparison: `git archive -o file.tar`, then `tar -xf file.tar`. Through a pipe (Node's
  `execFileSync("tar", …, { input })`) about one unpacking in a hundred fails with EPIPE on a busy computer, and the failed test
  looks like a fault of the add-on.
- Env change → container recreated → log restarts (use timestamps).
- Compose project name = the folder name: two repos' `tests/e2e` would share one project → a top-level `name:`.
- `textures/ui/mute` doesn't exist and `mute_on` is the chat-mute bubble (sound on and off: a pair of your own, §5);
  `textures/items/barrier` doesn't exist.
- Lang values can't rely on leading/trailing spaces.
- `menu_category: none` breaks `/give` on item formats < 1.21.120.
- Experimental items: constructible, not storable → `ItemTypes.get`.
- String command params: no `30`, no `1:30`.
- Script-run commands bypass rights and cheats; `/op` from a script doesn't op a simulated player.
- Simulated players: `isFirstEvent` always false; `playerInteractWithBlock` on a chest only with something in the hand.
- `world.beforeEvents` handlers are read-only; so are custom command callbacks.
- `show()` → `UserBusy` while the chat is open.
- jsp-raknet speaks RakNet 10 → patch to 11; raknet-native won't build on macOS arm64 without cmake; the bots'
  bedrock-protocol lags the game (3.61.0: up to 1.26.60).
- BDS ≥ 1.26.5x: NetherNet for real clients (LAN); check the transport for bots too.
- Docker Desktop on Apple Silicon: amd64 image only.
- Gmail blocks `.mcaddon`; iOS opens it only via Files → Share.
- A look-alike item must not get an icon; never override vanilla textures in an RP.
- Name collisions in translations (Russian «сундук-ловушка» = Trapped Chest; «Камера», «Наблюдатель» exist too):
  grep the vanilla lang before naming.
- A one-time flag set before the thing really happened → lost forever on a full inventory / quit.
- A list of the game's blocks written by hand (stones, woods) is out of date with every game update, and what isn't in it falls to
  the last rule without a word. Let the server's test go through `ItemTypes.getAll()` and fail for whatever looks like one of them
  and isn't in it: a line in the log that asks "is there a new one among these?" had the new stone in it, and nobody read it.
- Generated help text must be checked against the rules (a "diamond or gold → iron" line implied gold → iron).

## 21. Checklists

**New add-on**
1. Scaffold it (`python3 <skill>/scripts/new_addon.py --dest ~/Dev/<repo> --ns <ns> --name "<Name>" --author …
   --url … --contact …`): layout (§2), fresh uuids, build guard, E2E harness, bots, playtest, the client-emu hookup,
   CLAUDE.md with the owner's conventions and inherited facts, AGENTS.md + the protocol, stubs. Read its WARNING lines.
2. On a Mac that already ran the pipeline, clone instead of downloading (APFS clones are instant): `node_modules`,
   `tests/e2e/bot/node_modules` (jsp-raknet already patched), `tests/e2e/.data-<v>` and `tools/playtest/.data-<v>`;
   in each copied `.data-*` delete `worlds/*` and the old add-on's mount dirs. The first run's log must show no
   download. A new BDS build, Script API or bedrock-protocol needs the owner's OK.
3. Script API version (§3); exact typings; tsconfig with the scripts. Never change the uuids later.
4. Check every planned name against the vanilla lang (§5); the owner picks the names.
5. Stage-0 spikes for what the design relies on (§1); the design doc with the owner's decisions.
6. CLAUDE.md (what, version, layout, architecture, verified facts, testing, deleted-do-not-re-add), QUESTIONS.md.
7. First E2E: the pack loads (`<Name> vX loaded` log line), a trivial check; smoke on the minimum version;
   `--nocheats`; `--bots`.

**New feature**
1. Design doc with options, recommendation, arguments against, owner decisions.
2. Pure module + unit tests first; then the engine glue; then E2E (sims), scripted player for forms, bots for
   rights/commands/real forms.
3. Multi-agent review (§17), fix confirmed findings, re-run everything.
4. Docs: README, CLAUDE.md, QUESTIONS.md, release notes, store texts.

**Release**
1. Version bump everywhere; `npm test`, `npm run typecheck`.
2. `node tests/e2e/all.mjs release`: `run.sh` on every played BDS version, `--smoke` on the minimum, `--nocheats`, `--bots`,
   `two_versions.mjs`; `forms-*.md` reviewed (in `.build/run-full-<version>/`);
   the rendering client walk in both languages (§15) with its audit, screenshots looked at.
3. Build; the release-time review lenses (§17); the beta-flow rehearsal on the emulator with the built `.mcaddon`,
   including the UPDATE of a world made with the previous public build, locally and, with the owner's OK, on their Realm
   (§15); GitHub pre-release → beta tester
   checklist → fixes → release; merge to main (`--no-ff --signoff`). A build that somebody else has is never changed
   under its version: fix → a new version. One that only the rehearsal device has: delete it there, import, and use new worlds (§15).
4. Store page + changelog; tell users how to update: the import adds the new version beside the old one, and a world
   is switched by hand in its settings (§15, §16). `two_versions.mjs` against every version that is out.

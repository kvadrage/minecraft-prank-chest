# Prank Chest — Claude Context

## What this project is
A Minecraft Bedrock Edition addon. A chest that looks and works exactly like a vanilla chest
(because it IS a vanilla `minecraft:chest`) but quietly downgrades items stored in it after a
configurable delay (default 1000 ticks = 50 seconds), once per item placement.

## Current version
**v0.3.2** on branch `feat/v0.2-vanilla-chest` (not yet merged to main).
v0.1.1 is on `main`. v0.2.0 never worked in game (see `docs/v0.3.0-RN.md` for why).
Merge to `main` after the user's in-game check (`QUESTIONS.md` lists the few things only a real client can confirm).

## Git workflow
- **Always work in a feature branch** (`feat/...`, `fix/...`, `docs/...`)
- **Never commit directly to `main`**
- Merge to `main` only after in-game testing passes
- Keep commits atomic with clear messages

## Tech stack
- `@minecraft/server` **stable 1.16.0** (not beta). Do NOT move to 2.x casually:
  2.x removes `world.beforeEvents.itemUseOn` and `worldInitialize`, renames `GameMode` members,
  and the user's game (1.26.13) only supports stable up to 2.6.0.
- Target: Bedrock 1.21.50+ (`min_engine_version` 1.21.50, item `format_version` 1.21.50).
  Played on 1.26.13 (Windows package 1.26.1301.0). E2E-verified on BDS 1.26.13.1 and 1.26.66.1; load + smoke test on 1.21.50.10.
- Behavior pack + a **name-only resource pack** (lang files for "P-Chest" / "P-сундук"; no textures, no icon —
  the item must look exactly like a vanilla chest everywhere, incl. the inventory). The RP reuses the v0.2 RP uuid
  so importing v0.3.x replaces the old texture-overriding pack.

## File structure
```
src/behavior_pack/
  manifest.json                 ← v0.3.2, uuid e39612b7… (keep the uuid: world data is tied to it); depends on the RP
  pack_icon.png
  items/prank_chest.json        ← custom item: block_placer → minecraft:chest, no icon, display_name prankchest.item.prank_chest
  recipes/prank_chest.json      ← #T# / #R# / ### (planks, tripwire hook, redstone), unlock: tripwire hook
  scripts/main.js               ← events, registry, double chests, drops, pistons, admin commands
  scripts/prank_logic.js        ← pure slot/timer state machine (no Minecraft imports)
  scripts/downgrades.js         ← the downgrade scheme: ladders + buildTable(exists) (no Minecraft imports)
src/resource_pack/
  manifest.json                 ← v0.3.2, uuid 084bec7c… (same uuid as the old v0.2 RP)
  texts/{en_US,en_GB,ru_RU}.lang ← prankchest.item.prank_chest = P-Chest / P-сундук
tests/unit/                     ← node:test unit tests for prank_logic.js and downgrades.js   (npm test)
tests/e2e/                      ← headless BDS + simulated-player end-to-end tests (npm run e2e, see its README)
tools/build-mcaddon.sh          ← builds dist/PrankChest-v<version>.mcaddon with BP + RP (npm run build)
tools/playtest/                 ← LAN Bedrock server (Docker) to join from a phone/tablet: tools/playtest/start.sh
package.json / tsconfig.json    ← dev only: `npm install`, `npm run typecheck` against @minecraft/server 1.16.0 typings
```

## Architecture (v0.3)
### Placement — engine does it
`items/prank_chest.json` has `"minecraft:block_placer": {"block": "minecraft:chest"}` and no `minecraft:icon`
(so it gets the vanilla chest's 3D icon). The engine places a real chest: correct facing, double-chest
pairing, sound, item consumption, and right-clicking an existing chest with the item opens it.
The script marks the chest:
1. `beforeEvents.itemUseOn` and `beforeEvents.playerInteractWithBlock` (both fire) record, per player,
   `{tick, cells}` — the clicked block and the cell next to the clicked face — when the held item is the prank item.
2. `afterEvents.playerPlaceBlock` (filtered to `minecraft:chest`): if the chest landed in one of those cells
   within 1 tick → consume that marker and `registerChest()`. Fallback: the player still holds a prank item
   (creative / stack left) → register too (`stats.placedByHeldItem`). A normal chest placed on a stale prank entry
   unregisters it. Verified with a real client (iPad 1.26.66, 2026-11-28): both before-events fire in the same tick
   as `playerPlaceBlock` (marker found; the fallback was not needed). Real clients repeat `itemUseOn` while the
   button is held, also when nothing gets placed.
3. `registerChest()` decides everything immediately — the engine pairs a new chest synchronously (verified:
   the container is already 54 slots inside `playerPlaceBlock`). 54 slots → we were placed second (`half` = 1):
   joined a registered prank chest → adopt its state; joined a normal chest → `baseline(…, 27)` marks the items in
   slots 0–26 (the existing chest's) SETTLED, i.e. protected. 27 slots → `half` = 0, empty state.

### Registry
One world dynamic property per prank chest: id `prankchest:chest|<dimId>|x|y|z`
(dimId is `minecraft:overworld` etc.), value `{"v":2,"s":[[slot,id,n,due,f?],…],"l":[[id,n,due,exp,f?],…],"z":size,"d":scheme,"t":seen,"h":half}`
(v1 rows `[slot,id,n,due]` from earlier builds are still read).
Survives reloads. Settings in `prankchest:settings` (`{delay, debug}`).
v0.2's single `prankchest:registry` JSON is migrated once on load and deleted.

### Timer / downgrade (`reconcile()` in prank_logic.js)
`tick()` runs every tick and processes the chests whose `phase` (hash of x/y/z mod 20) matches, so each
chest is reconciled once per 20 ticks without a burst. Per chest state: `slots` (slot → `{id, n, due, f?}`),
`limbo` (recently removed tracked items, 200-tick grace), `sz` (container size), `seen` (last reconcile tick).
- same item in the same slot (same typeId, and same fingerprint `f` = damage|name|enchants for tools/armor)
  → keeps its deadline (`due`, an absolute `system.currentTick`) or `SETTLED` (-1)
- items that left a slot or a shrinking stack become a budget (this poll + limbo): a stack that appears
  elsewhere (move, split, merge, cursor drag, put back within 10 s) reclaims its state → no re-prank, no timer reset.
  Exact-size matches are handed out for all slots before partial "biggest piece" claims.
- new downgradable item → `due = now + delay`; growth of a SETTLED stack by items from outside → new deadline
- `now >= due` → replace the stack with the next tier, keep name/lore/compatible enchantments/wear ratio,
  then SETTLED → **each placement is downgraded exactly once**
- `due - now > delay` is clamped (delay lowered with the admin command)
- container size change 27↔54: slots shift by `sizeShift` (main.js: growing → 0; shrinking → −27 if this chest
  was the second half, else 0; unknown → inferred from contents)
`system.currentTick` persists across restarts (verified), so timers keep running in real game time;
while a chunk is unloaded nothing is processed, and expired timers fire as soon as it loads.

### Double chests
Both halves expose the same 54-slot container with identical slot order, and **the half placed first owns
slots 0–26** (verified for all directions). The whole double chest is pranked if either half is a prank chest
(pre-existing items of a joined normal chest are protected by the baseline). If both halves are prank chests,
the smaller key runs the timers, first adopting the partner's state if the partner's `seen` is newer, then
mirrors the result to the partner (only when it differs). `findPrankPartner()` = registered lateral neighbour
whose container really is the same one: `sharesContainer()` puts a `minecraft:barrier` into a free slot, looks for
it through the neighbour, and removes it in the same tick (two different empty double chests look identical by
contents). When any chest is broken/exploded/pushed away, registered lateral neighbours are processed 1 tick later
(`touchNeighbours()`), so a quick break-and-rebuild can't hide the 54→27 change.

### Break / explosion — vanilla break, swap the drop
Breaking is NOT cancelled (tool durability, contents, creative behaviour all vanilla).
`beforeEvents.playerBreakBlock` (survival/adventure only) and `beforeEvents.explosion` add a *pending drop*
for the prank chest's position (not when `doTileDrops` is off); `afterEvents.entitySpawn` replaces the nearest
single `minecraft:chest` item entity spawned within 1.5 (break) / 2.5 (explosion) blocks — only once the block
is really gone — with one `prankchest:prank_chest` (name tag kept). A fallback scan runs 2 ticks later. `afterEvents.playerBreakBlock` / `afterEvents.blockExplode`
unregister. Any other removal (/setblock, /fill, …) is caught by the poll (block no longer a chest).

### Pistons
Bedrock pistons push chests. `afterEvents.pistonActivate` moves the registry entries (and their saved state)
to the destination immediately: push vector from the piston's `facing_direction` (2→+z, 3→−z, 4→+x, 5→−x;
vertical pistons inferred from the attached block next to the head), negated when retracting.
While the chest is a `minecraft:moving_block` the poll skips it.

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
`serialize()` writes `d` before `t` (`stripSeen` needs `t` last).

### Admin commands (cheats/operator)
`/scriptevent prankchest:delay <ticks>`, `/scriptevent prankchest:status`, `/scriptevent prankchest:debug on|off`
(debug logs every placement event: tick, cells, held item, marker), `/scriptevent prankchest:scan [radius]` (chests
around the player, `PRANK` = registered; from the server console it scans around every player).
Play-server console: `BDS_CONTAINER=prankchest-play tests/e2e/bds-cmd.sh "<command>"`; `clear @a <item> -1 0`
counts a player's items without removing them.

## Verified facts (BDS 1.26.13.1 E2E, do not re-litigate)
- Block inventory: `block.getComponent("minecraft:inventory").container` (27 or 54 slots).
- Chest facing state: `minecraft:cardinal_direction`, value = direction the latch faces (vanilla placement faces the player).
- `Dimension.id` = `"minecraft:overworld"`.
- `beforeEvents.explosion.getImpactedBlocks()` works in 1.16.0.
- Piston `facing_direction`: 2→+z, 3→−z, 4→+x, 5→−x.
- Simulated players only work in a pack that imports `@minecraft/server-gametest` (hence the test build).

## Playtest from another device
`tools/playtest/start.sh` starts BDS (default 1.26.66.1 — must equal the client's version) with the real BP+RP
(mounted live from `src/`), creative flat world, cheats, everyone operator, online-mode on, `texturepack-required`.
BDS ≥ 1.26.5x only accepts the **NetherNet** transport (HTTP signaling on TCP 19132 + UDP); behind Docker's NAT
`server-udp-ports=<host LAN IP>:19132:19132` is required, and both 19132/tcp and 19132/udp are published.
RakNet is rejected by current clients. Clients: Play → Servers → Add Server → host IP, port 19132.

## Testing
- `npm test` — unit tests of the state machine (moves, splits, merges, swaps, 27↔54 shifts, baseline, serialization)
  and of the downgrade scheme (expected ladders, nothing into gold from below, no cycles/dirt, missing tiers skipped).
- `tests/e2e/run.sh` (Docker) — 134 checks with simulated players incl. a server restart; `--smoke` for builds older than 1.21.120 (no world-level simulated players).
  `BDS_VERSION=1.26.66.1 tests/e2e/run.sh` for other builds; `tests/e2e/run-filter.sh "name,…"` for a subset.
- `/reload` cannot pick up a newly *added* script file — restart the server after adding one.
Things a headless server cannot check (icon look, crafting UI, sounds) are listed in `QUESTIONS.md`.

## Deleted (do not re-add)
- v0.1 entity/custom-block files (`blocks/`, `entities/`, `loot_tables/`, RP entity/animation/model/render files)
- RP textures/`item_texture.json` (v0.2): they overrode the vanilla chest textures for every chest. The RP is back in
  v0.3.1 for names only — never put textures or a `minecraft:icon` in it
- BP `texts/` (item names live in the RP)

## Migration (v0.2 → v0.3)
Same BP uuid, version bumped → re-import replaces it; the v0.2 registry is migrated automatically.
The RP keeps the old "Prank Chest Resources" uuid, so re-importing replaces it (now names only).
v0.1.x → v0.3: `/kill @e[type=prankchest:prank_chest]` first (old entity chests).

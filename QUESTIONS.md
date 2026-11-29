# QUESTIONS — status for v0.4.0

## Answered (verified on Bedrock Dedicated Server 1.26.13.1 and 1.26.66.1 by `tests/e2e`)

Decided by you (2026-11-27): the prank chest stays in the creative inventory; it is named
**P-Chest** / **P-сундук**; it must look exactly like a vanilla chest everywhere.

The eight v0.2 open questions, with what the end-to-end tests showed:

| # | Question | Answer |
|---|---|---|
| Q1 | Block inventory component name | `block.getComponent("minecraft:inventory").container` works (`"inventory"` too). 27 slots, 54 for a double chest. |
| Q2 | Does `setPermutation(air)` clear a chest? | Not needed any more — v0.3 lets vanilla break the chest. (`/setblock … air` removal is detected by the poll.) |
| Q3 | Chest facing state key | `minecraft:cardinal_direction` (`north/south/east/west`). Placement is done by the engine now, so the script never sets it. |
| Q4 | Facing convention | The value is the direction the latch faces; a chest placed by a player faces the player. v0.2 had it backwards — irrelevant now. |
| Q5 | `beforeEvents.explosion.getImpactedBlocks()` in 1.16.0 | Works. Explosions clean up the registry and the dropped chest item is swapped for a prank chest item. |
| Q6 | `Dimension.id` format | `"minecraft:overworld"` (namespaced). |
| Q7 | Dynamic property size limit | ~32 KB per string property. v0.3 stores one small property per chest, so the limit no longer matters. |
| Q8 | `beforeEvents.itemUseOn` for an item without `block_placer` | Moot: the item now HAS `minecraft:block_placer` → `minecraft:chest`, and both `itemUseOn` and `playerInteractWithBlock` fire. |

Other facts the tests established: both halves of a double chest see the same 54-slot
container in the same order, and the half placed **first** owns slots 0–26;
`system.currentTick` continues across server restarts; pistons can push chests
(piston `facing_direction` 2→+z, 3→−z, 4→+x, 5→−x).

## Confirmed with a real client (iPad, Minecraft 1.26.66, LAN play server, 2026-11-28)

- **Look** — the item looks like a vanilla chest in the inventory and hand; placing and
  opening work like a vanilla chest.
- **The prank itself** — placement is recognised (`itemUseOn` + `playerInteractWithBlock`
  fire in the same tick as `playerPlaceBlock`), and after 50 s diamonds ×64 → gold ingots,
  raw gold → raw iron, iron sword → copper sword.
- Note: the vanilla **Trapped Chest** is called «Сундук-ловушка» in Russian — it is not the
  prank chest. The prank chest is «P-сундук» and looks like a *normal* chest.

## Still needs a real game client (a headless server can't show these)

Still to confirm in game (v0.4.0 is released; whatever these turn up goes into the next version):

00. **v0.4 rules** — put netherite, stone, logs, a water bucket, a bucket of fish, a spawn egg,
    a shulker box with something in it, bread and a chest into a P-сундук; a minute later:
    netherite → diamond or gold, stone → some log, logs → some dirt, water bucket → stick,
    fish bucket / egg / shulker (and its contents) unchanged, bread gone, chest → grass block.
0. **Re-placement (v0.3.3)** — put an iron sword into a P-сундук, wait a minute → copper.
   Leave it for 2+ minutes → still copper. Take it out, put it back → a minute later stone.
   Move it between slots inside the chest (tap on iPad; drag with the mouse on Windows) → no
   extra downgrade. Put 5 iron onto a downgraded iron stack → a minute later only 5 turn to
   copper (in a free slot).
1. **Item name** — "P-Chest" (English) / "P-сундук" (Russian). If you see
   `prankchest.item.prank_chest` instead, the resource pack wasn't applied.
   (The window of a placed chest still says "Chest" — the Script API can't rename block entities.)
2. **Crafting** — the recipe works in a crafting table (planks + tripwire hook + redstone).
3. **Sound** — the quiet click when something gets downgraded is subtle enough
   (`random.click`, volume 0.35, pitch 1.6). There is no in-game switch yet: turning it off means
   `playSoundOnDowngrade: false` in `scripts/main.js`, a new build with a **higher version** and
   importing it again (a local world on a tablet ignores a re-import of the same version). An
   in-game setting is planned for v0.5.

## Design questions — answered

- **v0.4 borderline cases** — kept as implemented (decided by you, 2026-11-28): bundles vanish
  with their contents (only shulker boxes are exempt); stone/wood slabs, stairs, walls, fences,
  doors → grass block (only full blocks count as "stone"/"wood"); kelp, bamboo, cactus → grass
  (they are blocks), wheat, beetroot, nether wart vanish; mods' `*_bucket` items are untouched.

- **Copper → gold was an upgrade** (a free copper→gold converter). Decided by you
  (2026-11-27): gold must be downgraded, with a logical scheme for everything. v0.3.2 ranks
  resources by rarity (diamond → gold → iron → copper → brick) and gear by quality (golden
  gear is never a target), keeps the item's kind and ends every ladder in junk of the same
  kind instead of dirt. See `docs/DESIGN.md` → Downgrade Chains.

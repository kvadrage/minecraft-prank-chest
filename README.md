# 🎭 Prank Chest

A Minecraft Bedrock Edition addon that adds a chest which looks and works exactly like a
normal chest — because it **is** a normal chest — but quietly downgrades what you store in it.

Put diamonds in, come back a minute later, find gold. Put the gold back — it turns into iron. 😈

## Features

- **Indistinguishable from a chest.** The placed block is a real vanilla `minecraft:chest`:
  same model, opening animation, sounds, 27 slots, double chests, hoppers, comparators.
  The item uses the vanilla chest's own look everywhere (inventory, hand, dropped). It is
  named **P-Chest** (Russian: **P-сундук**) so *you* can tell it apart.
- **Timed downgrade.** Whatever you put in is downgraded once, a configurable time later
  (default 1000 ticks = 50 s = one in-game hour). Left lying there it stays that way; take it
  out and put it back (into this or another prank chest) and it is downgraded again after the
  same time. Rearranging inside the chest doesn't count; adding items to a stack only
  downgrades the added ones. Name, lore, compatible enchantments and wear are kept — a
  *Sharpness V* netherite sword becomes a *Sharpness V* diamond sword.
- **Logical chains.** Every step is worse in both value and usefulness (so the chest can
  never be used to turn copper into gold), an item stays the same kind, and the bottom of
  each ladder is junk of that kind:
  - ingots: netherite → diamond → gold → iron → copper → brick (netherite scrap → diamond)
  - ores: ancient debris → diamond → gold → iron → copper → coal ore → stone
    (deepslate ores the same, ending in deepslate; nether gold ore → nether quartz ore → netherrack)
  - raw ores: raw gold → raw iron → raw copper; their blocks the same
  - storage blocks: netherite → diamond → gold → iron → copper → bricks; nuggets: gold → iron → copper
  - emerald → lapis lazuli (also ore, deepslate ore, block)
  - tools and weapons (sword, pickaxe, axe, shovel, hoe, spear): netherite → diamond → iron →
    copper → stone → wooden → stick
  - armor: netherite → diamond → iron → chainmail → copper → leather → leather (the item);
    helmets skip chainmail (an iron and a chainmail helmet are identical)
  - horse armor: netherite → diamond → golden → iron → copper → leather → leather
  - the gilding peels off: golden tools → wooden (golden sword and spear → stick, since a
    wooden one would hit as hard and last longer), golden armor → leather,
    enchanted golden apple → golden apple → apple, golden carrot → carrot,
    glistering melon slice → melon slice
  (tiers whose items don't exist in your game version are skipped; gear never comes out
  with more uses left than it had; no step makes an item worth more in villager trades —
  e.g. raw copper is not turned into clay, which stone masons buy)
- **v0.4 — everything else gets pranked too:**
  - netherite (ingot, scrap, block, tools, weapons, armor, horse and nautilus armor) → diamond **or** gold,
    at random (the same kind of item);
  - stone blocks → a random log; wood blocks (logs, planks …) → a random kind of dirt;
  - buckets without a creature (empty, water, lava, milk, powder snow) → stick;
  - every other block (mods too) → grass block;
  - every other item (mods too) → **vanishes** — elytra, totems, books, food, potions included;
  - never touched: buckets with a creature, spawn eggs, shulker boxes (with their contents),
    the grass block.
- Updating the addon (or the game) never pranks what is already in a chest: items that
  only become downgradable with the new version are left alone; things stored afterwards
  are pranked.
- Breaking a prank chest drops a prank chest item (not a normal chest) plus the contents.
  Explosions too. Pistons can push it and it stays a prank chest.
- Placing a prank chest next to a normal chest makes the whole double chest a prank chest,
  but items that were already in the normal chest are left alone.

## Crafting

```
[ Plank ] [ Tripwire Hook ] [ Plank ]
[ Plank ] [ Redstone Dust ] [ Plank ]
[ Plank ] [    Plank      ] [ Plank ]
```
Any planks. Tripwire hook = it's a trap.

## Install

1. Download `PrankChest-v0.4.0.mcaddon` from the
   [v0.4.0-beta release](https://github.com/kvadrage/minecraft-prank-chest/releases/tag/v0.4.0-beta),
   or build it: `tools/build-mcaddon.sh` → `dist/PrankChest-v0.4.0.mcaddon`.
2. Open the `.mcaddon` file — Minecraft imports it.
3. In the world settings, enable the **Prank Chest** behavior pack (its resource pack comes
   with it). No experiments needed.

Requires Bedrock **1.21.50** or newer. Upgrading from v0.2/v0.3.x: both packs replace
themselves (same ids, newer version).

### Try it from a phone or tablet

`tools/playtest/start.sh` starts a Bedrock server with the addon on your local network
(Docker). On the device: **Play → Servers → Add Server**, address = the IP the script
prints, port `19132`. The device's Minecraft version must match the server's
(`BDS_VERSION`, default 1.26.66.1). `tools/playtest/start.sh stop` stops it.

## Admin commands

Need cheats / operator:

| Command | Does |
|---|---|
| `/scriptevent prankchest:delay <ticks>` | Set the downgrade delay (20 ticks = 1 s). Saved in the world. |
| `/scriptevent prankchest:status` | Number of prank chests, running timers, downgrades so far |
| `/scriptevent prankchest:debug on` / `off` | Verbose messages in the content log (incl. every placement) |
| `/scriptevent prankchest:scan [radius]` | Lists the chests around you (default radius 8) and marks prank chests `PRANK` |

## Development

```
src/behavior_pack/        the addon
  items/prank_chest.json  custom item: places a vanilla chest via minecraft:block_placer
  recipes/                crafting recipe
  scripts/main.js         events, registry, downgrade, drops, pistons
  scripts/downgrades.js   the downgrade scheme (pure JS)
  scripts/prank_logic.js  slot/timer state machine (pure JS)
src/resource_pack/        item names only (P-Chest / P-сундук) — no textures
tests/unit/               Node unit tests (timer logic, scheme)     → npm test
tests/e2e/                Bedrock Dedicated Server + simulated players in Docker → npm run e2e
tools/build-mcaddon.sh    → dist/PrankChest-v<version>.mcaddon     → npm run build
```

`npm install` once for the type definitions, then `npm run typecheck`.
Script API: `@minecraft/server` 1.16.0 (stable). Design notes: [docs/DESIGN.md](docs/DESIGN.md),
release notes: [docs/v0.4.0-RN.md](docs/v0.4.0-RN.md), [docs/v0.3.0-RN.md](docs/v0.3.0-RN.md).

## License

Apache License 2.0 — see [LICENSE](LICENSE)

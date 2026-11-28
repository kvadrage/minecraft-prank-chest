# 🎭 Prank Chest

A Minecraft Bedrock Edition addon that adds a chest which looks and works exactly like a
normal chest — because it **is** a normal chest — but quietly downgrades what you store in it.

Put diamonds in, come back a minute later, find iron. 😈

## Features

- **Indistinguishable from a chest.** The placed block is a real vanilla `minecraft:chest`:
  same model, opening animation, sounds, 27 slots, double chests, hoppers, comparators.
  The item uses the vanilla chest's own look everywhere (inventory, hand, dropped). It is
  named **P-Chest** (Russian: **P-сундук**) so *you* can tell it apart.
- **Timed downgrade.** Each stack gets downgraded once, a configurable time after it was
  put in (default 1000 ticks = 50 s = one in-game hour). Name, lore, compatible
  enchantments and wear are kept — a *Sharpness V* netherite sword becomes a *Sharpness V*
  diamond sword.
- **Chains** — ores (incl. deepslate), ingots/gems, tools and armor:
  - ores: ancient debris → diamond ore → iron ore → copper ore → gold ore → dirt
  - ingots: netherite → diamond → iron → copper → gold → dirt
  - tools: netherite → diamond → iron → copper → wooden → golden → dirt
  - armor: netherite → diamond → iron → copper → leather → golden → dirt
  (copper tools/armor only on game versions that have them; otherwise that tier is skipped)
- Everything else is left alone.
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

1. Build: `tools/build-mcaddon.sh` → `dist/PrankChest-v0.3.1.mcaddon` (or grab it from a release).
2. Open the `.mcaddon` file — Minecraft imports it.
3. In the world settings, enable the **Prank Chest** behavior pack (its resource pack comes
   with it). No experiments needed.

Requires Bedrock **1.21.50** or newer. Upgrading from v0.2/v0.3.0: both packs replace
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
| `/scriptevent prankchest:debug on` / `off` | Verbose messages in the content log |

## Development

```
src/behavior_pack/        the addon
  items/prank_chest.json  custom item: places a vanilla chest via minecraft:block_placer
  recipes/                crafting recipe
  scripts/main.js         events, registry, downgrade, drops, pistons
  scripts/prank_logic.js  slot/timer state machine (pure JS)
src/resource_pack/        item names only (P-Chest / P-сундук) — no textures
tests/unit/               Node unit tests for prank_logic.js       → npm test
tests/e2e/                Bedrock Dedicated Server + simulated players in Docker → npm run e2e
tools/build-mcaddon.sh    → dist/PrankChest-v<version>.mcaddon     → npm run build
```

`npm install` once for the type definitions, then `npm run typecheck`.
Script API: `@minecraft/server` 1.16.0 (stable). Design notes: [docs/DESIGN.md](docs/DESIGN.md),
release notes: [docs/v0.3.0-RN.md](docs/v0.3.0-RN.md).

## License

Apache License 2.0 — see [LICENSE](LICENSE)

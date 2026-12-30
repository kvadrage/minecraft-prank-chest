# Prank Chest — Design Specification

> The original design (v0.1) with the item rules of v0.3 and v0.4 added. For crafting, settings and commands as they are
> now see the [README](../README.md); for the architecture see `CLAUDE.md`.

## Overview

**Prank Chest** is a custom block that looks and behaves exactly like a normal chest, with one key difference: items placed inside it are secretly downgraded to lower-tier equivalents after a configurable delay.

## Crafting Recipe

Like a regular chest, with **Redstone Dust** in the center and a **Tripwire Hook** above it (without the hook it would be
a note block):

```
[Plank] [Tripwire Hook] [Plank]
[Plank] [Redstone Dust] [Plank]
[Plank] [    Plank    ] [Plank]
```

- Uses any wood plank variant (oak, birch, spruce, etc.)
- Yields: 1 Prank Chest

## Visual Appearance

- **Identical** to a normal chest in all aspects:
  - Same texture
  - Same opening/closing animation
  - Same sounds
  - No visual indicator that it's a Prank Chest
- Players cannot distinguish a Prank Chest from a regular one without breaking it (drops "Prank Chest" item)

## Core Mechanic — Timed Item Downgrade

### Trigger

- When a player places an item into the Prank Chest, a **countdown timer** starts for that item
- After the timer expires, the item is **replaced** with its downgraded equivalent
- Default delay: **1 in-game hour** (= 50 real-world seconds at default daylight cycle speed)
- Delay is **configurable** via addon settings (see Configuration section)

### Timer Behavior (v0.3.3, decided by the user 2026-11-28)

- The trigger is **putting items into** a prank chest: after they have lain there for the delay
  they are downgraded **once** (e.g. 32 diamond ore → 32 gold ore).
- Items that just lie there are never downgraded again, however long and however often the
  chest is opened.
- Taken out and put back — into the same prank chest or another one — they are a new
  placement: downgraded again after the delay (iron sword → copper → … one step per placement).
- Rearranging inside the chest (moving, splitting, merging stacks, mouse drags) is not a new
  placement.
- Items added to a stack get their own timer: what has been downgraded already stays as it is, what
  still waits goes at its own time (the downgraded part moves to another slot, since one stack can't hold
  two items). Items added within a few
  seconds of each other share one timer, which then runs the full delay from the last of them.
- Taking an item out while its timer runs cancels it; putting it back starts a new one.
- If the chest is broken before the timer expires, items drop in their **original** form.

## Downgrade Chains (v0.3.2+)

The scheme lives in `src/behavior_pack/scripts/downgrades.js` and is unit-tested in
`tests/unit/downgrades.test.mjs`. Rules:

1. **Every step is worse in both value and usefulness.** A prank chest can never be used as
   a converter; in particular nothing ever turns *into* gold from a cheaper item.
2. **An item stays the same kind:** ingot → ingot, ore → ore, pickaxe → pickaxe.
3. **The bottom of every ladder is junk of the same kind** (brick, stone, stick, leather …),
   not dirt.
4. **Resources are ranked by rarity** (gold sits above iron). **Gear is ranked by quality:**
   golden tools and armor are poor, so they are never a target — their gilding peels off.
   Horse armor is the exception: golden horse armor really is better than iron (7 vs 5).
5. Steps whose items don't exist in the running game version are skipped.
6. No step makes an item worth more in villager trades (an emerald converter) — so raw
   copper is the bottom of the raw ores, not clay (stone masons buy clay balls). Steps into
   items villagers buy are fine when the source is worth more (a wooden sword → a stick).
7. Still once per placement; name, lore, compatible enchantments and wear ratio are kept,
   but gear never comes out with more uses left than it had (a fresh golden pickaxe,
   32 uses, becomes a wooden pickaxe with 32 uses left, not 59).
8. When the set of downgradable items changes (addon or game update), items already in a
   chest that just became downgradable are protected once; only things stored afterwards
   are pranked (the scheme signature `d` saved with each chest).

### Resources (by rarity)

| Kind | Ladder |
|------|--------|
| Ingots / gems | netherite ingot → diamond → gold ingot → iron ingot → copper ingot → **brick** |
| | netherite scrap → diamond |
| Ores | ancient debris → diamond ore → gold ore → iron ore → copper ore → coal ore → **stone** |
| Deepslate ores | deepslate diamond → gold → iron → copper → coal ore → **deepslate** |
| Nether | nether gold ore → nether quartz ore → **netherrack** |
| Raw ores | raw gold → raw iron → raw copper (clay would sell to stone masons: 10 clay = 1 emerald) |
| Raw ore blocks | raw gold block → raw iron block → raw copper block |
| Storage blocks | netherite → diamond → gold → iron → copper block → **bricks** |
| Nuggets | gold nugget → iron nugget → copper nugget |
| Emerald fades to lapis | emerald → lapis lazuli; emerald ore → lapis ore (also deepslate); emerald block → lapis block |
| Golden food | enchanted golden apple → golden apple → apple; golden carrot → carrot; glistering melon slice → melon slice |

### Gear (by quality)

| Kind | Ladder | Backing numbers |
|------|--------|-----------------|
| Sword, pickaxe, axe, shovel, hoe, spear | netherite → diamond → iron → copper → stone → wooden → **stick** | durability 2031 → 1561 → 250 → 190 → 131 → 59 |
| Golden pickaxe, axe, shovel, hoe | golden → wooden (slower; uses left capped) | |
| Golden sword, spear | golden → **stick** | a wooden one hits as hard (5) and lasts longer (59 vs 32) |
| Chestplate, leggings, boots | netherite → diamond → iron → chainmail → copper → leather → **leather** (item) | set defense 20+12 → 20+8 → 15 → 12 → 10 → 7 |
| Helmet | netherite → diamond → iron → copper → leather → **leather**; chainmail → copper | iron = chainmail helmet (2 armor, 165 uses); copper 2 armor, 121 uses |
| Golden armor | golden → leather | |
| Horse armor | netherite → diamond → golden → iron → copper → leather → **leather** | armor 19 → 11 → 7 → 5 → 4 → 3 |

Durabilities measured on BDS 1.26.66.1; defense values from minecraft.wiki (Armor, Horse Armor, Tiers).

### Everything else (v0.4, decided by the user 2026-11-28)

These supplement the ladders above:

- netherite (ingot, scrap, block, tools, weapons, armor, horse/nautilus armor) → the diamond **or**
  gold equivalent, at random (this replaces the netherite → diamond steps above);
- stone blocks → a random log; wood blocks → a random dirt; buckets without a creature → stick;
- never touched: buckets with a creature, spawn eggs, shulker boxes (with contents), grass block;
- any other block (mods too) → grass block; any other item (mods too) → vanishes.

See `docs/v0.4.0-RN.md` for the full lists.

### Items Not in Any Chain (v0.3 — superseded by the v0.4 rules above)

- coal, redstone, quartz, amethyst, lapis — no cheaper twin of the same kind
- unique items without tiers: elytra, totem, trident, mace, bows, shield, enchanted books
  (ruining them would be griefing, not a prank)
- other food, potions and ordinary blocks

## Configuration

Settings accessible via addon configuration (world settings or `variables.json`):

| Setting | Default | Description |
|---------|---------|-------------|
| `downgrade_delay_ticks` | 1000 | Delay before downgrade in game ticks (1000 ticks = 50 sec = 1 in-game hour) |
| `play_sound_on_downgrade` | true | Play a subtle sound when downgrade occurs |
| `show_particles_on_downgrade` | false | Show particles when downgrade happens (off by default — too obvious) |

## Sound & Particle Effects (Optional)

- **Sound on downgrade:** A quiet, subtle "click" or "shimmer" — should not be obvious
- **Particles:** Disabled by default; if enabled, a small puff of redstone particles inside the chest

## Technical Notes

### Block Identity
- Custom block ID: `prankchest:prank_chest`
- Must register with `BlockPermutation` to behave like a container
- Needs custom container component via Script API

### Script API Requirements
- `@minecraft/server` — for block events, inventory management, scheduling
- `@minecraft/server-ui` (optional) — if we add settings UI later

### Key Implementation Challenges
1. **Custom container block** — Bedrock doesn't easily allow custom blocks with chest-like inventory UI. Approaches:
   - Use `minecraft:entity` with inventory component (entity-based chest)
   - Use script API to intercept interactions and manage virtual inventory
   - Override vanilla chest behavior when placed in specific conditions
2. **Timer system** — need persistent per-slot timers that survive chunk unloading
3. **Visual mimicry** — matching vanilla chest appearance exactly

### Recommended Approach (v1.0)
Use an **entity-based approach**:
- Prank Chest is a custom entity with `minecraft:inventory` component
- Placed as a block with entity attached (like vanilla chest entity)
- Script API handles the downgrade logic via `system.runInterval()`

## Future Ideas

- **Upgrade Chest** — opposite effect, upgrades items (much rarer recipe)
- **Random Chest** — randomly upgrades OR downgrades
- **Troll notifications** — optional chat message when someone gets pranked
- **Statistics** — track how many items have been pranked

## Known Limitations (v0.1)

- **Block item icon** shows as oak planks, not a chest texture — needs custom icon PNG in `textures/items/` + `minecraft:icon` in block JSON
- **No lid-open animation** — entity is static; animation requires animation controller wired to player-proximity query (v0.2)
- **Container interaction** relies on Bedrock's native `minecraft:inventory` behavior — if chest screen doesn't open in some versions, may need `playerInteractWithEntity` handler workaround
- **Visual "blink"** — block placeholder briefly visible before entity spawns

## Version History

| Version | Status | Notes |
|---------|--------|-------|
| v0.1 | ✅ Done | Entity-based chest, all downgrade chains, per-slot timers, crafting recipe, persistence |
| v0.2 | ❌ Did not work in game | Vanilla-chest rewrite with script placement (see v0.3.0-RN.md for why it failed) |
| v0.3 | ✅ E2E-tested on BDS | Real vanilla chest placed by the engine (`block_placer`), vanilla break with swapped drop, copper tier enabled where it exists |
| v0.3.2 | ✅ E2E-tested on BDS | New downgrade scheme: no upgrades into gold, same-kind junk endings, stone/chainmail/spears/horse armor/raw ores/blocks/nuggets/golden food |
| v0.3.3 | ✅ E2E-tested on BDS | Re-placement: items put back are downgraded again; topped-up stacks only downgrade the added items |
| v0.4.0 | ✅ E2E-tested on BDS | Everything gets pranked: netherite → diamond/gold at random, stone → log, wood → dirt, buckets → stick, other blocks → grass, other items vanish |

> **Implementation note (v0.3):** the "entity-based approach" and "custom block" sections above
> are historical. The placed object is a vanilla `minecraft:chest`; see `CLAUDE.md` and
> `docs/v0.3.0-RN.md` for the current architecture.

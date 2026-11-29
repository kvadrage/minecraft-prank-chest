# 🎭 Prank Chest

A Minecraft Bedrock Edition addon that adds a chest which looks and works exactly like a
normal chest — because it **is** a normal chest — but quietly downgrades what you store in it.

Put diamonds in, come back a minute later, find gold. Put the gold back — it turns into iron. 😈

> **NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.**
> Free add-on. Contact: kvadrage@gmail.com · [Issues](https://github.com/kvadrage/minecraft-prank-chest/issues)

## ⚠️ Read this first

This is a prank, and it **destroys things on purpose**. Use it in worlds where everyone is
in on the joke — or keep a backup.

- Whatever is put into a prank chest changes after about a minute. **Most items simply
  vanish** — elytra, totems, tridents, enchanted and written books, maps, music discs,
  potions, food, bundles *with everything inside them*. Most blocks become grass blocks
  (a dragon egg or a beacon too). Nothing comes back.
- Hoppers or farms that unload into a prank chest get everything they deliver downgraded —
  most farm output (crops, mob drops) simply vanishes.
- A placed prank chest can't be told apart from a normal chest — not even by you. Mark
  yours (a sign, a hidden note) if it stands next to real chests.
- Placing a prank chest next to a normal chest makes the whole double chest a prank chest
  (what was already in it is safe; what goes in afterwards is not).
- **Achievements are switched off for good in any world that has this add-on** (true for
  every add-on that isn't from the Marketplace).
- Never touched: shulker boxes (and their contents), spawn eggs, buckets with a creature.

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
  *Sharpness V* netherite sword can become a *Sharpness V* diamond (or golden) sword.
- **Logical chains.** Every step is worse in both value and usefulness (so the chest can
  never be used to turn copper into gold), an item stays the same kind, and the bottom of
  each ladder is junk of that kind:
  - netherite anything (ingot, scrap, block, tools, weapons, armor) → the diamond **or** gold
    version, at random (v0.4, below); the ladders continue from there
  - ingots: diamond → gold → iron → copper → brick
  - ores: ancient debris → diamond → gold → iron → copper → coal ore → stone
    (deepslate ores the same, ending in deepslate; nether gold ore → nether quartz ore → netherrack)
  - raw ores: raw gold → raw iron → raw copper; their blocks the same
  - storage blocks: diamond → gold → iron → copper → bricks; nuggets: gold → iron → copper
  - emerald → lapis lazuli (also ore, deepslate ore, block)
  - tools and weapons (sword, pickaxe, axe, shovel, hoe, spear): diamond → iron →
    copper → stone → wooden → stick
  - armor: diamond → iron → chainmail → copper → leather → leather (the item);
    helmets skip chainmail (an iron and a chainmail helmet are identical)
  - horse armor: diamond → golden → iron → copper → leather → leather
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

Download `PrankChest-v0.4.0.mcaddon` from the
[latest release](https://github.com/kvadrage/minecraft-prank-chest/releases/latest)
(or build it: `tools/build-mcaddon.sh` → `dist/PrankChest-v0.4.0.mcaddon`). Requires Bedrock
**1.21.50** or newer. No experiments, no cheats.

- **Windows, Android, ChromeOS:** open the `.mcaddon` file — Minecraft imports it.
- **iPhone/iPad:** download the file in Safari, open it in the **Files** app (Downloads), tap
  **Share → Minecraft** (if Minecraft isn't listed, tap *More*). Tapping the file alone only
  shows a preview. Email doesn't work: Gmail refuses `.mcaddon` attachments — send the
  release link instead.
- Then *World settings → Behavior packs → Prank Chest → Activate* (its resource pack comes
  with it). Best in a new world or a copy: achievements get switched off. If the import says
  *duplicate pack*, that version is already installed — just activate it.
- **Xbox, PlayStation, Switch:** the simplest way is to join a world hosted on a PC/phone/tablet
  that has the add-on, or a Realm (below) — the packs download automatically.
- **Realms:** activate the add-on in a local world, back up the Realm, then
  *Realm settings → Replace World* with that local world.
- **Dedicated server (BDS):** copy `PrankChest_BP` to `development_behavior_packs/` (or
  `behavior_packs/`) and `PrankChest_RP` to `resource_packs/`, list them in the world's
  `world_behavior_packs.json` (`e39612b7-1e67-4fc8-a292-de4d26796ffc`, version `[0, 4, 0]`) and
  `world_resource_packs.json` (`084bec7c-e550-4a0c-ae13-a9afdd97ff7e`, `[0, 4, 0]`), and set
  `texturepack-required=true` so players get the item names.
- **Get the chest:** craft it (below) or take **P-Chest / P-сундук** from the creative
  inventory — it sits next to the normal chests and looks exactly like one (it is *not* the
  trapped chest).

Upgrading: newer versions replace older ones (same pack ids). From v0.1.x, run
`/kill @e[type=prankchest:prank_chest]` first (old entity chests).

**Uninstall:** deactivate the behavior pack in the world settings. Placed prank chests become
normal chests and items keep whatever they had turned into; P-Chest items still in inventories
disappear (the game no longer knows them).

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
| `/scriptevent prankchest:status` | Number of prank chests, running timers, downgrades since the world was loaded |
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
store/curseforge/         store page texts, images and the upload checklist
```

`npm install` once for the type definitions, then `npm run typecheck`.
Script API: `@minecraft/server` 1.16.0 (stable). Design notes: [docs/DESIGN.md](docs/DESIGN.md),
release notes: [docs/v0.4.0-RN.md](docs/v0.4.0-RN.md), [docs/v0.3.0-RN.md](docs/v0.3.0-RN.md).

## License, disclaimer, contact

Apache License 2.0 — see [LICENSE](LICENSE).

NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.
Minecraft is a trademark of Mojang Synergies AB.

Contact: kvadrage@gmail.com — bugs and ideas welcome in
[Issues](https://github.com/kvadrage/minecraft-prank-chest/issues).

---

### По-русски

**Prank Chest (P-сундук)** — сундук, который выглядит и работает как обычный, но всё, что в
него кладут, примерно через минуту портится: незерит → алмаз или золото, алмазы → золото,
железный меч → медный, камень → случайное бревно, брёвна и доски → случайная земля, вёдра без
живности → палка, прочие блоки → блок травы, а **большинство предметов исчезает навсегда**
(элитры, тотемы, книги, еда, мешки вместе с содержимым). Шалкеровые ящики, яйца призыва и
вёдра с живностью не трогаются. В мире с аддоном **достижения отключаются навсегда**. Ставьте его там, где все в
курсе шутки, или сделайте копию мира. Установка: откройте `.mcaddon` (на iPhone/iPad —
скачайте в Safari, затем «Файлы» → «Загрузки» → файл → «Поделиться» → Minecraft; по почте Gmail
такой файл не пропускает — пришлите ссылку), затем «Настройки мира» → «Наборы параметров» →
Prank Chest → «Активировать»; на консолях — через Realm или мир друга. Не является официальным продуктом
Minecraft и не связан с Mojang или Microsoft. Связь: kvadrage@gmail.com

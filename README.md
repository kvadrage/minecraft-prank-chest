# 🎭 Prank Chest

<img src="src/behavior_pack/pack_icon.png" width="150" align="right" alt="A wooden chest, open just a crack. A red eye looks out.">

A Minecraft Bedrock Edition add-on: a chest that looks and works exactly like a normal chest
— because it **is** a normal chest — but quietly downgrades what you store in it.

Put diamonds in, come back a minute later, find gold. Put the gold back — it turns into iron. 😈

**Download:** [CurseForge](https://www.curseforge.com/minecraft-bedrock/addons/prank-chest) ·
[MCPEDL](https://mcpedl.com/prank-chest/) ·
[GitHub](https://github.com/kvadrage/minecraft-prank-chest/releases/latest)

![The same chest before and 50 seconds later](store/curseforge/images/gallery-01-before-after.png)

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
- A placed prank chest can't be told apart from a normal chest by looking at it — not even by
  you. Mark yours (a sign, a hidden note) if it stands next to real chests; operators can check
  a chest with the P-Book.
- Placing a prank chest next to a normal chest makes the whole double chest a prank chest
  (what was already in it is safe; what goes in afterwards is not).
- **Achievements are switched off for good in any world that has this add-on** (true for
  every add-on that isn't from the Marketplace).
- Never touched: shulker boxes (and their contents), spawn eggs, buckets with a creature.

## Languages

The add-on speaks your game's language. The chest is called "P-" plus the game's word for a chest. Typing **P-** into
the creative search finds it in every language:

| | | |
|---|---|---|
| English: **P-Chest** | Bahasa Indonesia: **P-Peti** | Deutsch: **P-Truhe** |
| Español: **P-Cofre** | Français: **P-Coffre** | Italiano: **P-Baule** |
| Polski: **P-skrzynia** | Português: **P-Baú** | Türkçe: **P-Sandık** |
| Русский: **P-сундук** | Українська: **P-скриня** | 日本語: **P-チェスト** |
| 한국어: **P-상자** | 简体中文: **P-箱子** | 繁體中文: **P-儲物箱** |

Spanish, Portuguese and French come in two versions each (Spain and Latin America, Brazil and Portugal, France and
Canada). In every other language the game shows the English texts. No native speaker has checked the 12 new languages
yet: if a line sounds wrong, please [tell me](https://github.com/kvadrage/minecraft-prank-chest/issues).

## Features

- **Indistinguishable from a chest.** The placed block is a real vanilla `minecraft:chest`:
  same model, opening animation, sounds, 27 slots, double chests, hoppers, comparators.
  The item uses the vanilla chest's own look everywhere (inventory, hand, dropped). Only its
  name, **P-Chest**, tells *you* which is which.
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
    version, at random; the ladders continue from there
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
- **Everything else gets pranked too:**
  - netherite (ingot, scrap, block, tools, weapons, armor, horse and nautilus armor) → diamond **or** gold,
    at random (the same kind of item);
  - stone blocks → a random log; wood blocks (logs, planks …) → a random kind of dirt;
  - buckets without a creature (empty, water, lava, milk, powder snow) → stick;
  - every other block (mods too) → grass block;
  - every other item (mods too) → **vanishes** — elytra, totems, books, food, potions included;
  - never touched: buckets with a creature, spawn eggs, shulker boxes (with their contents),
    the grass block.
- Updating the add-on (or the game) never pranks what is already in a chest: items that
  only become downgradable with the new version are left alone; things stored afterwards
  are pranked.
- Breaking a prank chest drops a prank chest item (not a normal chest) plus the contents.
  Explosions too. Pistons can push it and it stays a prank chest.
- Placing a prank chest next to a normal chest makes the whole double chest a prank chest,
  but items that were already in the normal chest are left alone.
- **The P-Book:** an in-game guide with the vanilla written-book look. The
  world's host (the first operator to join) gets one automatically; operators can give more with
  `/prankchest:book [player]` (no recipe, not in the creative inventory). Use it — or tap any
  block with it — to read *How it works*, *What becomes what* (generated from the rules of your
  game version, item names in your language), *Never touched* and *Tips*.
  **Only operators** also see the settings, the counters and the **chest check**: tap a chest
  with the book to see whether it is a prank chest, how many stacks are waiting and when the next
  change comes. For anyone else the book says nothing about chests (tapping one just opens it).
- **Settings in the game (operators):** the delay (presets 10 s · 30 s · 50 s · 2 · 5 · 10
  · 20 min, or your own: `90`, `1,5`, `1:30`, `2m`, `1m30s`, `1h`; 1 s to 24 h) and the downgrade
  sound (the "item broke" sound, **off by default** — everyone nearby would hear it), from the book or
  with `/prankchest:` commands — they work **without cheats**.
- **Two versions in one world do no harm** (from v0.5.2 on): only one of them works. If the other one is older than
  0.5.2, the new one waits and tells the first operator who joins which pack to remove.

## Crafting

```
[ Plank ] [ Tripwire Hook ] [ Plank ]
[ Plank ] [ Redstone Dust ] [ Plank ]
[ Plank ] [    Plank      ] [ Plank ]
```
Any planks. Tripwire hook = it's a trap.

## Install

Download `PrankChest-v0.5.2.mcaddon` from the
[latest release](https://github.com/kvadrage/minecraft-prank-chest/releases/latest) or from
[CurseForge](https://www.curseforge.com/minecraft-bedrock/addons/prank-chest) (a new version shows up there once they have
checked it). It needs Bedrock **1.21.100** or newer, no experiments and no cheats. (For 1.21.50–1.21.9x there is
[v0.4.0](https://github.com/kvadrage/minecraft-prank-chest/releases/tag/v0.4.0), without the P-Book.)
Or build it: `tools/build-mcaddon.sh` → `dist/PrankChest-v<version>.mcaddon`.

- **Windows, Android, ChromeOS:** open the `.mcaddon` file — Minecraft imports it.
- **iPhone/iPad:** download the file in Safari, open it in the **Files** app (Downloads), tap
  **Share → Minecraft** (if Minecraft isn't listed, tap *More*). Tapping the file alone only
  shows a preview. Email doesn't work: Gmail refuses `.mcaddon` attachments — send the
  link instead.
- Then the world's settings → *Behavior packs* → *Available* → **Prank Chest 0.5.2** → *Activate* (its resource
  pack comes with it). Best in a new world or a copy: achievements get switched off. If the import says
  *duplicate pack*, that version is already installed — just activate it.
- **Xbox, PlayStation, Switch** can't open the file. Join a world that has the add-on: a friend's (on a PC, phone or
  tablet) or a Realm. Both need the same version of Minecraft, you need a Microsoft account, and when the game asks
  about the packs, accept them.
- **Realms:** import the file on the owner's device, then *Realm Hub* → *World* → *Edit world* → *Behavior packs* →
  *Available* → **Prank Chest 0.5.2** → *Activate*, go back and choose *Save changes*. If the game answers "There was a
  problem", save once more. Switch *Shared packs* on (same screen, *Resource packs*), so that everyone who joins gets the
  item names and the P-Book's texts. A whole local world goes there with the three dots → *Replace World*; save the
  Realm's old world first (*Saves* → *Save active world*).
- **Dedicated server (BDS):** unpack the `.mcaddon` (it is a zip archive). Copy `PrankChest_BP` to
  `development_behavior_packs/` (or `behavior_packs/`) and `PrankChest_RP` to `resource_packs/`, list them in the world's
  `world_behavior_packs.json` (`e39612b7-1e67-4fc8-a292-de4d26796ffc`, the version from its
  `manifest.json`, e.g. `[0, 5, 2]`) and `world_resource_packs.json`
  (`084bec7c-e550-4a0c-ae13-a9afdd97ff7e`, same version), and set `texturepack-required=true` so
  players get the item names and the P-Book texts. Operators (`permissions.json` / `op`) get the
  P-Book and the settings.
- **Get the chest:** craft it (above) or take it from the creative inventory: type **P-** into the search, and the
  P-Chest comes up (its name is translated, so "P-Chest" finds it only in an English game). It looks exactly like a normal
  chest; the look-alike right next to the normal one is the vanilla Trapped Chest.

### Update from an older version

Minecraft keeps the old version when you import a new one, and a world stays on the version it has. So:

1. Open the new `.mcaddon` with Minecraft, as above.
2. The world's settings (the pencil) → *Behavior packs* → *Available*: activate **Prank Chest 0.5.2** (look for the number;
   the new pack can be the last one in the list, below an old "Prank Chest" that you imported earlier). If the game asks,
   choose **Add the pack anyway**.
3. *Active*: remove the old one. Up to v0.5.1 it is just called "Prank Chest", since v0.5.2 the name has the number.
   The game warns about lost data; choose **Just continue**. Your P-Chests, their timers and the settings stay.
4. Open the world. The first operator reads in the chat which version is running. The P-Book says it too: *Settings* →
   *Version*.
5. When all your worlds have the new version, you can delete the old one from the device: the game's own *Settings* →
   *Storage* → *Behavior packs* → *Manage*. This list shows the number of every version. Tick the old **Prank Chest**,
   *Delete*, then the same under *Resource packs*.

Do it in this order. If you open the world without any Prank Chest in between, the P-Chest items and P-Books in
inventories and chests disappear (placed P-Chests stay, as normal chests, until the add-on is back). An old
*Prank Chest Resources* among the resource packs does no harm; you can remove it.

Never leave two versions **older than 0.5.2** switched on in one world: both work at once, and what is in the chests
gets worse until it is gone.

**On a Realm** switch it right there, and there is nothing to remove. First keep a copy: *Realm Hub* → *World* → *Saves* →
*Save active world*. Then *Edit world* → *Behavior packs* → *Available* → **Prank Chest 0.5.2** → *Activate*, **Add the
pack anyway**, go back, *Save changes*. The new version takes the place of the old one; your P-Chests, their timers and
the settings stay.

- Before that, the Realm's screens can say "No active behavior packs" although the old version works. They don't show a
  version older than the one on your device. Until the new one is activated, don't save any other change there (choose
  *Discard changes*): that could switch the old one off.
- If you put a whole local world there instead (*Replace World*), switch the old version off in it first, and remove the
  old *Prank Chest Resources* under *Resource packs* too. With both versions on, the Realm runs the new one with the texts
  of the old one, and you read things like `prankchest.time.s`. If you ever see that: *Edit world* → *Behavior packs* →
  *Active*, remove Prank Chest 0.5.2, activate it again right away under *Available*, *Save changes*.

On a dedicated server: stop it, replace both folders with those from the new `.mcaddon` (a zip archive), and change the
version in both lists.
From v0.1.x, run `/kill @e[type=prankchest:prank_chest]` first (old entity chests).

**Uninstall:** remove *Prank Chest* from the world's behavior packs and *Prank Chest Resources* from its resource packs.
Placed P-Chests become normal chests and items keep whatever they had turned into; P-Chest items and P-Books disappear
from inventories and chests — the game no longer knows them. If you switch the add-on on again later, the placed ones are
P-Chests again and whatever you stored in them meanwhile gets worse, so empty them first.

### Try it from a phone or tablet

`tools/playtest/start.sh` starts a Bedrock server with the add-on on your local network
(Docker). On the device: **Play → Servers → Add Server**, address = the IP the script
prints, port `19132`. The device's Minecraft version must match the server's
(`BDS_VERSION`, default 1.26.71.1). `tools/playtest/start.sh stop` stops it.

## Admin commands

Operators only, **no cheats needed** (v0.5):

| Command | Does |
|---|---|
| `/prankchest:book [player]` | Give the P-Book (to yourself or to a player) |
| `/prankchest:settings` | Open the settings |
| `/prankchest:delay [number] [s\|m\|h]` | Show or set the delay: `30`, `1.5`, `2 m`, `1.5 h` (1 s – 24 h) |
| `/prankchest:sound [on\|off]` | Show or set the downgrade sound (item break, off by default) |
| `/prankchest:status` | Counters (prank chests, timers, downgrades, books) |
| `/prankchest:scan [radius]` | Chests around you, prank chests marked `PRANK` |

Need cheats / operator (also from the server console):

| Command | Does |
|---|---|
| `/scriptevent prankchest:delay <ticks>` | Set the downgrade delay (20 ticks = 1 s). Saved in the world. |
| `/scriptevent prankchest:status` | Number of prank chests, running timers, downgrades since the world was loaded |
| `/scriptevent prankchest:sound on` / `off` | The downgrade sound (item break) |
| `/scriptevent prankchest:debug on` / `off` | Verbose messages in the content log (incl. every placement) |
| `/scriptevent prankchest:scan [radius]` | Lists the chests around you (default radius 8) and marks prank chests `PRANK` |

## Development

```
src/behavior_pack/        the add-on
  items/prank_chest.json  custom item: places a vanilla chest via minecraft:block_placer
  items/prank_book.json   the P-Book (vanilla written-book icon)
  recipes/                crafting recipe
  scripts/main.js         events, registry, downgrade, drops, pistons, P-Book wiring
  scripts/kinds.js        the kinds of chests and the item of each (pure JS)
  scripts/downgrades.js   the downgrade scheme (pure JS)
  scripts/prank_logic.js  slot/timer state machine (pure JS)
  scripts/settings.js     settings: options, storage, delay parsing (pure JS)
  scripts/guide_content.js P-Book pages (pure JS)
  scripts/book.js         P-Book forms (server-ui)
  scripts/commands.js     /prankchest: commands
  scripts/versions.js     two versions in one world: which one works (pure JS)
src/resource_pack/        texts only (item names, the P-Book; 19 language files) — no textures
tests/unit/               Node unit tests (timer logic, scheme, languages …) → npm test
tests/model/              a stand-in for the game: this source and the released one in the same random worlds
tests/e2e/                Bedrock Dedicated Server + simulated players in Docker → npm run e2e
  two_versions.mjs        old and new releases together in one world
  all.mjs                 all of these runs side by side
tools/build-mcaddon.sh    → dist/PrankChest-v<version>.mcaddon     → npm run build
store/curseforge/         store page texts, images and the upload checklist
```

`npm install` once for the type definitions, then `npm run typecheck`.
Script API: `@minecraft/server` 2.1.0 + `@minecraft/server-ui` 2.0.0 (stable). Design notes: [docs/DESIGN.md](docs/DESIGN.md),
[docs/v0.5-DESIGN.md](docs/v0.5-DESIGN.md), [docs/v0.5.2-DESIGN.md](docs/v0.5.2-DESIGN.md); release notes:
[docs/v0.5.2-RN.md](docs/v0.5.2-RN.md), [docs/v0.5.1-RN.md](docs/v0.5.1-RN.md),
[docs/v0.4.0-RN.md](docs/v0.4.0-RN.md), [docs/v0.3.0-RN.md](docs/v0.3.0-RN.md).

## License, disclaimer, contact

Apache License 2.0 — see [LICENSE](LICENSE).

NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.
Minecraft is a trademark of Mojang Synergies AB.

Contact: kvadrage@gmail.com — bugs and ideas welcome in
[Issues](https://github.com/kvadrage/minecraft-prank-chest/issues).

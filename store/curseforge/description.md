**NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.**

# Prank Chest

A chest that looks and works exactly like a normal chest — because it **is** a normal chest — but whatever you put into it quietly turns into something worse about a minute later. Diamonds become gold. Put the gold back and it becomes iron.

Made for worlds you share with friends who enjoy a good prank. Only the world owner or server admin can add it — use it where everyone is in on the joke, never to destroy the items of players who didn't agree to it.

## ⚠️ Read this first

This add-on **changes and removes items on purpose**:

- After about a minute, **most items put into a prank chest are gone for good** — elytra, totems, tridents, enchanted and written books, maps, music discs, potions, food, bundles together with everything inside them. Most blocks turn into grass blocks.
- Hoppers or farms that unload into a prank chest get everything they deliver downgraded — most farm output (crops, mob drops) simply vanishes.
- A placed prank chest can't be told apart from a normal chest by looking — not even by its owner. Mark yours (operators can check a chest with the P-Book).
- Placing a prank chest next to a normal chest makes the whole double chest a prank chest (what was already inside is safe; what is stored afterwards is not).
- **Achievements are switched off for good** in a world with this add-on (as with every add-on that isn't from the Marketplace). Try it in a new world or a copy.
- Never touched: **shulker boxes** (and their contents), **spawn eggs**, **buckets with a creature**.

## What it adds

- **P-Chest** (Russian: **P-сундук**) — an item that places a *real* vanilla chest: same model, animation, sounds, 27 slots, double chests, hoppers and comparators. In the inventory it looks exactly like a chest too.
- Things put into it are **downgraded once**, 1000 ticks (≈ 50 seconds) later:
  - left lying there → nothing more happens;
  - taken out and put back (into this or another prank chest) → downgraded **again** after the same time;
  - moved, split or merged inside the chest → doesn't count;
  - added to a stack that is already there → only the added items are downgraded.
- Names, lore, compatible enchantments and wear are kept: a *Sharpness V* netherite sword can become a *Sharpness V* diamond sword.
- Breaking or blowing up a prank chest drops a prank chest (not a normal one). Pistons can push it and it stays a prank chest.
- **P-Book** (Russian: **P-книга**) — an in-game guide with the vanilla written-book look: how it works, what becomes what (generated from the rules of your game version; texts in English or Russian, item names in your game's language), what is never touched, tips. The world's host gets it automatically; operators can give it to anyone with `/prankchest:book <player>`. No recipe, not in the creative inventory.
- **Settings in the game, operators only:** the delay (one-tap presets 10 s · 30 s · 50 s · 2 · 5 · 10 · 20 min, or your own value from 1 s to 24 h) and the downgrade sound (the "item broke" sound, off by default) — from the P-Book or with `/prankchest:` commands, **no cheats needed**. Operators also see a **chest check**: tap a chest with the book to see whether it is a prank chest and when the next change comes. For everyone else the book says nothing about chests.

## What becomes what

**Ladders** (one step per placement):

- **Netherite** (ingot, scrap, block, tools, weapons, armor, horse and nautilus armor) → the **diamond or gold** version, at random
- Diamond → gold ingot → iron ingot → copper ingot → brick
- Ores: ancient debris → diamond ore → gold ore → iron ore → copper ore → coal ore → stone (deepslate ores the same, down to deepslate; nether gold ore → nether quartz ore → netherrack)
- Raw gold → raw iron → raw copper; storage blocks diamond → gold → iron → copper → bricks; nuggets gold → iron → copper; emerald → lapis lazuli
- Tools and weapons (sword, pickaxe, axe, shovel, hoe, spear): diamond → iron → copper → stone → wooden → stick
- Armor: diamond → iron → chainmail → copper → leather → leather (the item); helmets skip chainmail (iron helmet → copper helmet). Horse armor: diamond → golden → iron → copper → leather → leather (the item)
- The gold peels off: golden tools → wooden (golden sword/spear → stick), golden armor → leather, golden apple → apple, golden carrot → carrot, glistering melon slice → melon slice

**Everything else:**

- Stone blocks (stone, cobblestone, granite, deepslate, tuff, blackstone, sandstone, netherrack, obsidian…) → a **random log**
- Wood blocks (logs, wood, stems, planks…) → a **random kind of dirt** (dirt, coarse dirt, rooted dirt, podzol, mud, mycelium)
- Buckets without a creature (empty, water, lava, milk, powder snow) → **stick**
- **Any other block** — from other add-ons too → **grass block**
- **Any other item** — from other add-ons too → **disappears**

So chains continue over several placements: copper ore → coal ore → stone → log → dirt → grass block.

## Getting the chest

Craft it in a crafting table (any planks; unlocks with the tripwire hook):

```
Plank   Tripwire Hook   Plank
Plank   Redstone Dust   Plank
Plank   Plank           Plank
```

…or take **P-Chest** from the creative inventory — it sits next to the normal chests and looks exactly like one (it is *not* the trapped chest).

The **P-Book** is not crafted: the host of the world (the first operator to join) gets one automatically; `/prankchest:book` gives another.

## Install

Download the `.mcaddon` file from the **Files** tab. Requires Bedrock **1.21.100 or newer** (tested on 1.26.13, 1.26.66 and 1.26.70; for 1.21.50–1.21.9x use [v0.4.0](https://github.com/kvadrage/minecraft-prank-chest/releases/tag/v0.4.0)). **No experiments, no cheats.**

- **Windows, Android:** open the `.mcaddon` file — Minecraft imports it.
- **iPhone/iPad:** download the file, open it in the **Files** app (Downloads), tap **Share → Minecraft** (tapping the file alone only shows a preview).
- Then *World settings → Behavior packs → Prank Chest → Activate* (the resource pack comes with it). If the import says *duplicate pack*, that version is already installed — just activate it.
- **Xbox, PlayStation, Switch:** the simplest way is to join a world hosted on a PC/phone/tablet that has the add-on, or a Realm — the packs download automatically.
- **Realms:** activate the add-on in a local world, back up your Realm, then *Realm settings → Replace World* with that world.
- **Dedicated server:** the `.mcaddon` is a zip — extract it, copy `PrankChest_BP` to `behavior_packs/` and `PrankChest_RP` to `resource_packs/`, add them to the world's `world_behavior_packs.json` (`e39612b7-1e67-4fc8-a292-de4d26796ffc`, `[0, 5, 1]`) and `world_resource_packs.json` (`084bec7c-e550-4a0c-ae13-a9afdd97ff7e`, `[0, 5, 1]`), and set `texturepack-required=true`. Operators get the P-Book and the settings.

**Uninstall:** deactivate the behavior pack. Placed prank chests become normal chests; items keep what they turned into; P-Chest items and P-Books in inventories disappear. If you activate it again later, those chests are prank chests again — empty them first.

## Admin commands

Operators, **no cheats needed:**

- `/prankchest:book [player]` — give the P-Book
- `/prankchest:settings` — open the settings
- `/prankchest:delay [number] [s|m|h]` — show or set the delay: `30`, `1.5`, `2 m`, `1.5 h` (1 s – 24 h)
- `/prankchest:sound [on|off]` — the downgrade sound (item break; off by default)
- `/prankchest:status`, `/prankchest:scan [radius]` — counters; chests around you, prank ones marked

With cheats (also from a server console):

- `/scriptevent prankchest:delay <ticks>` — change the delay (20 ticks = 1 second), saved in the world
- `/scriptevent prankchest:status` — prank chests, running timers, downgrades since the world was loaded
- `/scriptevent prankchest:scan 8` — lists the chests around you and marks the prank ones
- `/scriptevent prankchest:debug on|off` — details in the content log

## FAQ

- **Does it work in multiplayer?** Yes — on worlds, LAN, Realms and dedicated servers. Players get the packs when they join.
- **Can I tell a placed prank chest apart?** Not by looking — that's how the prank works. An operator can tap a chest with the P-Book, or list the chests around them with `/prankchest:scan`.
- **Will updating the add-on destroy what's already stored?** No — after an update, items that weren't affected before are protected once; only things stored afterwards follow the new rules.
- **Other add-ons?** It doesn't override anything vanilla. Their items and blocks follow the "any other item/block" rules.

---

## По-русски

**Prank Chest (P-сундук)** выглядит и работает как обычный сундук — потому что это и есть обычный сундук, — но всё, что в него кладут, примерно через минуту портится: незерит → алмаз или золото, алмазы → золото, железный меч → медный, камень → случайное бревно, брёвна и доски → случайная земля, вёдра без живности → палка, прочие блоки → блок травы, а **большинство предметов исчезает навсегда** (элитры, тотемы, книги, еда, мешки вместе с содержимым).

- Если положить и не трогать — портится **один раз**. Если вынуть и положить снова — портится **ещё раз**. Перекладывание внутри сундука не считается.
- Не портятся никогда: **шалкеровые ящики** (вместе с содержимым), **яйца призыва**, **вёдра с живностью**.
- Ставьте его только там, где все в курсе шутки (или в копии мира), — не для того, чтобы портить вещи тем, кто на это не соглашался.
- В мире с аддоном **достижения отключаются навсегда** — пробуйте в новом мире или копии.
- Поставленный P-сундук не отличить от обычного — пометьте свой.
- **P-книга**: инструкция в игре (как это работает, что во что превращается, что не трогается, советы). Хозяин мира получает её автоматически, операторы выдают командой `/prankchest:book <игрок>`. Только операторы видят настройки — задержку (10 с … 20 мин или своя, от 1 с до 24 ч) и «Звук поломки» (по умолчанию выключен) — и проверку сундука (тапни книгой по сундуку). Команды `/prankchest:…` (только для операторов) работают без читов.

**Установка:** скачайте `.mcaddon` во вкладке Files и откройте файл (на iPhone/iPad — в приложении «Файлы» → «Поделиться» → Minecraft), затем «Настройки мира» → «Наборы параметров» → Prank Chest → «Активировать». Эксперименты и читы не нужны, Bedrock 1.21.100+ (для 1.21.50–1.21.9x — [версия 0.4.0](https://github.com/kvadrage/minecraft-prank-chest/releases/tag/v0.4.0)). На консолях — через Realm или мир друга.

НЕ ЯВЛЯЕТСЯ ОФИЦИАЛЬНЫМ ПРОДУКТОМ MINECRAFT. НЕ ОДОБРЕН MOJANG ИЛИ MICROSOFT И НЕ СВЯЗАН С НИМИ. Связь: kvadrage@gmail.com

---

## Source, bugs, contact

- Made and maintained by kvadrage (not by Mojang or Microsoft). Contact: kvadrage@gmail.com
- Source code and issue tracker: https://github.com/kvadrage/minecraft-prank-chest
- License: Apache 2.0.
- AI disclosure: the project logo, the MCPEDL thumbnail and the chest picture in the "Read this first" image are AI-assisted artwork (the same picture is the pack icon). In the game the P-Chest looks exactly like a vanilla chest — no eye. The three infographics in the gallery are illustrations; the other gallery images are real game screenshots.

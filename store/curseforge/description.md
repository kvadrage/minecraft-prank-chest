Everyone in your world knows there's a P-Chest somewhere. Your friend stashes diamonds in the chest by your door anyway. Fifty seconds later they open it. Gold. They put the gold back and wait. Iron.

**P-Chest** looks and works exactly like a normal chest, because it is one. It just quietly makes whatever goes in worse, or gone, about 50 seconds later. Operators can change the delay.

![The same chest before and 50 seconds later](https://media.forgecdn.net/attachments/2389/146/gallery-01-before-after-png.png)

It's a prank for your own world and friends who are in on the joke. Only the world's owner or a server admin can add it, and it does nothing anywhere else. Once it's in, anyone in the world can craft a P-Chest, so tell everyone it's on before you place the first one.

## How it works

Putting items in starts the timer. When it runs out, they get one step worse. Just once. Take them out and put them back, and they get worse again. Moving things around inside doesn't count. Grab them before the timer runs out and nothing happens.

- Diamond → gold → iron → copper → brick → gone
- Iron sword → copper → stone → wooden → stick
- Your Sharpness V netherite sword stays Sharpness V. Just diamond now. Or gold.
- Stone → random log → random dirt → grass block (most other blocks go straight to grass block)
- Most other items just vanish: food, potions, books, elytra, totems, even bundles with everything inside

Never touched: shulker boxes (and what's in them), spawn eggs, buckets with a creature.

## Getting one

```
Plank   Tripwire Hook   Plank
Plank   Redstone Dust   Plank
Plank   Plank           Plank
```

Any planks. The tripwire hook is a hint: it's a trap. Or take it from the creative inventory: type **P-** into the search, and the P-Chest comes up. (The look-alike right next to the normal chest is the vanilla Trapped Chest, not this one.)

Placed, it's a vanilla chest: same look, same sound, opens and pairs into a double chest like any other. Only its name in your inventory gives it away, so mark yours. Operators can still tell: tap a chest with the P-Book, or run `/prankchest:scan` to find the P-Chests nearby.

![Two chests that look the same. One of them is a P-Chest.](https://media.forgecdn.net/attachments/2389/149/gallery-04-which-one-png.png)

Careful next to your own chests: a P-Chest pairs with a normal one, and then the whole double chest is a P-Chest. What was already inside stays safe; what goes in later doesn't.

## The P-Book

The world's host (on a server, the first operator to join) gets one automatically. Anyone holding it can read the rules, so hand your friends a copy with `/prankchest:book <player>`. Operators also get:

- **Delay:** a preset from 10 s to 20 min, or any time from 1 s to 24 h
- **Sound:** an "item broke" sound whenever something in a P-Chest gets worse. Off by default; turn it on and everyone nearby hears it. Fair warning, or a punchline.
- **Chest check:** tap a chest with the book to see if it's a P-Chest
- **Version** (from 0.5.2 on): which version is running in this world, and how to update it

![The P-Book's first page, as an operator sees it](https://media.forgecdn.net/attachments/2389/152/gallery-05-pbook-png.png)

Operator commands work without cheats: `/prankchest:book`, `/prankchest:settings`, `/prankchest:delay`, `/prankchest:sound`, `/prankchest:status` and `/prankchest:scan`. Quick test: `/prankchest:delay 10`, put an iron sword in, count to ten. `/prankchest:delay 50` sets it back.

## Before you install

- It really destroys items. There's no undo.
- Prank friends who are up for it. If someone didn't sign up for the joke, it's not a prank, it's griefing.
- Anything a hopper or farm drops into it gets downgraded too.
- Achievements switch off for good in a world with it, as with any non-Marketplace add-on. Try a new world or a copy.
- To remove it, take Prank Chest out of the world's behavior packs (and Prank Chest Resources out of its resource packs). Placed P-Chests become normal chests; P-Chest items and P-Books disappear from inventories and chests. Switch it on again later and they're P-Chests again: whatever you stored in them meanwhile gets worse, so empty them first.

## Install

1. Download the `.mcaddon` file.
2. Import it. **Windows, Android:** open the file. **iPhone, iPad:** download it in Safari, open it in the Files app, then tap Share → Minecraft.
3. World settings → Behavior packs → Available → Prank Chest (if there are several, the one with the highest number) → Activate. Its resource pack comes along.

**Xbox, PlayStation, Switch:** join a Realm or a friend's world that has it, on the same version of Minecraft.

**Your own Realm or a dedicated server:** the steps are in the README on GitHub, linked at the bottom of this page.

No experiments, no cheats. Needs Bedrock 1.21.100 or newer.

## Updating

Minecraft keeps the old version when you import a new one, and your world stays on the old one until you switch it:

1. Open the new file with Minecraft.
2. World settings → Behavior packs → Available: activate the Prank Chest with the highest number (it can be the last one in the list). If the game asks, pick "Add the pack anyway".
3. Active: remove the old one. Up to 0.5.1 it's just called "Prank Chest"; newer ones have the number in the name. The game warns about lost data. Pick "Just continue": your P-Chests and settings stay.
4. Open the world. The chat says which version is running, and so does the P-Book, under Settings (both from 0.5.2 on).

Do it in this order. If you open the world without any Prank Chest in between, P-Chest items and P-Books disappear from inventories and chests.

On a Realm: Realm Hub → World → Edit world → Behavior packs → Available, activate the new version, then Save changes. It takes the old one's place, so there's nothing to remove. Until then, save no other change there: the Realm's screens may not show the old version, and saving could switch it off.

From 0.5.2 on, two versions in one world do no harm. Only one works, and if it's the old one, the host reads what to remove.

## Languages

From 0.5.2 on the add-on speaks your game's language. The chest is "P-" plus the game's own word for a chest. Typing **P-** into the creative search finds it in every language:

English: P-Chest · Deutsch: P-Truhe · Español: P-Cofre · Français: P-Coffre · Italiano: P-Baule · Português: P-Baú · Polski: P-skrzynia · Türkçe: P-Sandık · Bahasa Indonesia: P-Peti · Русский: P-сундук · Українська: P-скриня · 日本語: P-チェスト · 한국어: P-상자 · 简体中文: P-箱子 · 繁體中文: P-儲物箱

Everywhere else it's English. Most of these haven't been checked by a native speaker yet, so if a line sounds wrong, tell me.

## Known limitations

- Nothing happens in unloaded chunks; overdue items change as soon as the chunk loads.
- A P-Chest copied or moved with `/clone` or a structure block comes out as a normal chest.
- On 1.21.100 copper gear is still experimental, so it's skipped: iron sword → stone sword.

## What's next

I'd like Prank Chest to grow into a family of trick chests: mimics, chests that run away, lucky chests, chests that spit out water or even diamonds and emeralds. No dates, no promises.

Bugs, questions, translations and chest ideas: [GitHub Issues](https://github.com/kvadrage/minecraft-prank-chest/issues) or kvadrage@gmail.com

Steps for a Realm or a dedicated server: [README on GitHub](https://github.com/kvadrage/minecraft-prank-chest#install)

NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.

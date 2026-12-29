Everyone in your world knows there's a P-Chest somewhere. Your friend stashes diamonds in the chest by your door anyway. Fifty seconds later they open it. Gold. They put the gold back and wait. Iron.

So they try the chest next to it. It bites.

**Prank Chest** adds three chests that look and work exactly like a normal chest, because each of them is one. They just have a bad habit:

- **P-Chest** quietly makes whatever goes in worse, or gone, about 50 seconds later.
- **P-Chomper** bites whoever taps it. A mouth full of teeth, a snap, and you're standing a step or two further back. Your hearts and your things stay as they are. Tap it again and it opens.
- **P-Shuffler** can't stand your sorting. Turn away, and everything in it lies somewhere else. It takes nothing and adds nothing.

![The same chest before and 50 seconds later](https://media.forgecdn.net/attachments/2389/146/gallery-01-before-after-png.png)

It's a prank for your own world and friends who are in on the joke. Only the world's owner or a server admin can add it, and it does nothing anywhere else. Once it's in, anyone in the world can craft these chests, so tell everyone it's on before you place the first one.

## P-Chest

Putting items in starts the timer. When it runs out, they get worse, and some are gone. Just once. Take them out and put them back, and they get worse again. Moving things around inside doesn't count. Grab them before the timer runs out and nothing happens. Operators can change the delay.

- Diamond → gold → iron → copper → brick → gone
- Iron sword → copper → stone → wooden → stick
- Your Sharpness V netherite sword stays Sharpness V. Just diamond now. Or gold.
- Stone → random log → random dirt → grass block (most other blocks go straight to grass block)
- Most other items just vanish: food, potions, books, elytra, totems, even bundles with everything inside

Never touched: shulker boxes (and what's in them), spawn eggs, buckets with a creature.

## P-Chomper

![Somebody has tapped a chest, and it bites](https://media.forgecdn.net/attachments/@@/gallery-02-chomper-png.png)

- It bites everybody once. After a bite all P-Chompers leave you alone for 5 to 20 minutes. Just long enough to forget.
- If nobody nearby is looking, the lid opens a crack and a red eye peeps out. You turn round, and it's a chest. Your friends saw it.
- Want to open it without a bite? Sneak and tap it with an empty hand. Or give it a bone: it licks you, and you're friends for 20 minutes. You keep the bone.
- It costs you nothing. No health, no armor, no items, and it never pushes anybody off an edge or into lava.

## P-Shuffler

![The same ten stacks before and after a P-Shuffler had a moment to itself](https://media.forgecdn.net/attachments/@@/gallery-12-shuffler-png.png)

- Put things in or take some out, close it and turn away. As soon as nobody is looking, every stack in it changes places. On PC or console look closely: sometimes the things make a face.
- It only moves things. Names, enchantments, filled bundles and maps come through untouched, and in a double chest it keeps to its own half.
- Want everything to stay in place? Sneak and open it with an empty hand. Next to a hopper it does nothing, so sorting machines are safe.

## Getting one

```
Plank   Tripwire Hook   Plank
Plank   (see below)     Plank
Plank   Plank           Plank
```

In the middle goes redstone dust for the P-Chest, a bone for the P-Chomper or a stick for the P-Shuffler. Any planks. The tripwire hook is a hint: it's a trap.

In Creative the P-Book hands them out: open it, pick a chest, tap **Take**, and it's in your hand. Or type **P-** into the creative search, and all three come up. (The look-alike right next to the normal chest is the vanilla Trapped Chest, not one of these.)

Placed, each of them is a vanilla chest: same look, same sound, opens and pairs into a double chest like any other. Only the name in your inventory gives it away, so mark yours. Operators can still tell: tap a chest with the P-Book, or run `/prankchest:scan` to find the ones nearby.

![Four chests that look the same: a P-Chest, a P-Chomper, a P-Shuffler and a normal one](https://media.forgecdn.net/attachments/@@/gallery-11-four-chests-png.png)

Careful next to your own chests: a P-Chest pairs with a normal one, and then the whole double chest is a P-Chest. What was already inside is safe until you take it out; what goes in later isn't.

## The P-Book

The world's host (on a server, the first operator to join) gets one automatically. Its title says which version is running. Anyone holding it can read the rules and, in Creative, take the chests out of it, so hand your friends a copy with `/prankchest:book <player>`. Operators also get:

- **P-Chomper, P-Shuffler:** a switch for each. Switched off, they're just chests.
- **Delay:** how long the P-Chest waits, a preset from 10 s to 20 min, or any time from 1 s to 24 h
- **Sound:** an "item broke" sound whenever something in a P-Chest gets worse. Off by default; turn it on and everyone nearby hears it. Fair warning, or a punchline.
- **Chest check:** tap a chest with the book to see which chest it is
- **Version:** how to update it, step by step

![The P-Book's first page, as an operator sees it](https://media.forgecdn.net/attachments/@@/gallery-05-pbook-png.png)

Operator commands work without cheats: `/prankchest:book`, `/prankchest:settings`, `/prankchest:delay`, `/prankchest:sound`, `/prankchest:status` and `/prankchest:scan`. Quick test: `/prankchest:delay 10`, put an iron sword in, count to ten. `/prankchest:delay 50` sets it back.

## Before you install

- The P-Chest really destroys items. There's no undo. (The other two take nothing.)
- Prank friends who are up for it. If someone didn't sign up for the joke, it's not a prank, it's griefing.
- Anything a hopper or farm drops into a P-Chest gets downgraded too.
- Don't count on achievements in a world with it: by the game's rules only add-ons from the Marketplace keep them. Try a new world or a copy.
- To remove it, take Prank Chest out of the world's behavior packs (and Prank Chest Resources out of its resource packs). Placed chests become normal chests; the add-on's own items and P-Books disappear from inventories and chests. Switch it on again later and they are what they were: whatever you stored in a P-Chest meanwhile gets worse, so empty it first.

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
3. Active: remove the old one. Up to 0.5.1 it's just called "Prank Chest"; newer ones have the number in the name. The game warns about lost data. Pick "Just continue": your chests and settings stay.
4. Open the world. The chat says which version is running, and so does the title of the P-Book. (In 0.5.2 look under Settings.)

Do it in this order. If you open the world without any Prank Chest in between, the add-on's own items and P-Books disappear from inventories and chests.

On a Realm: Realm Hub → World → Edit world → Behavior packs → Available, activate the new version, then Save changes. It takes the old one's place, so there's nothing to remove. Until then, save no other change there: the Realm's screens may not show the old version, and saving could switch it off.

From 0.5.2 on, two versions in one world do no harm. Only one works, and if it's the old one, the host reads what to remove.

## Languages

The add-on speaks your game's language. The chest is "P-" plus the game's own word for a chest. Typing **P-** into the creative search finds it in every language:

English: P-Chest · Deutsch: P-Truhe · Español: P-Cofre · Français: P-Coffre · Italiano: P-Baule · Português: P-Baú · Polski: P-skrzynia · Türkçe: P-Sandık · Bahasa Indonesia: P-Peti · Русский: P-сундук · Українська: P-скриня · 日本語: P-チェスト · 한국어: P-상자 · 简体中文: P-箱子 · 繁體中文: P-儲物箱

Everywhere else it's English. Most of these haven't been checked by a native speaker yet, so if a line sounds wrong, tell me.

## Known limitations

- Nothing happens in unloaded chunks; overdue items change as soon as the chunk loads.
- Any of the three copied or moved with `/clone` or a structure block comes out as a normal chest.
- On 1.21.100 copper gear is still experimental, so it's skipped: iron sword → stone sword.

## What's next

The family can grow: chests that run away, lucky chests, chests that spit out water or even diamonds and emeralds. No dates, no promises.

Bugs, questions, translations and chest ideas: [GitHub Issues](https://github.com/kvadrage/minecraft-prank-chest/issues) or kvadrage@gmail.com

Steps for a Realm or a dedicated server: [README on GitHub](https://github.com/kvadrage/minecraft-prank-chest#install)

NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.

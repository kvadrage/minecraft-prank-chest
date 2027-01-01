# History — what went into each version, how it was tested, who decided

The working notes of the versions, newest first, moved here from `CLAUDE.md` on 2026-12-28 so that that file stays short. Each part says
what was true when it was written. What players read about a version is in `docs/v*-RN.md`, reasons and rules are in the design papers
(`docs/v0.5-DESIGN.md`, `docs/v0.5.2-DESIGN.md`, `docs/v0.6-DESIGN.md`), the state of today is in `CLAUDE.md`. "Readers", "reviewers" and
"fresh eyes" are agents with one question each (`docs/ADDON-PIPELINE.md` §17), not players.

## v0.6.4 (begun 2026-12-30): a switch for the P-Chest, and a P-Chomper that bites every time
After the release of 0.6.3 the owner got a plan (`dist/next/plan-ru.md`, not in git) with five questions and answered "Делай все сам" ("do it
all yourself", 2026-12-30): make 0.6.4 with the switch; try the P-хвастун and two spare ideas on people, with drafts in a file of their own;
publish the clips and two messages once they have sound and 0.6.4 is out; run the quick tests on GitHub; switch on the link for bug
reports on CurseForge. It doesn't cover the release of 0.6.4 itself, and the owner sees the new lines of the game before it.
- **Why a switch.** Only the P-Chest ruins things, and only the P-Chest couldn't be switched off. Six of seven readers of the store page
  stumbled over that. The promise in the plan: switched off it is a normal chest; switched on again, what already lies in it isn't spoiled.
- **How.** The first idea was to skip a switched-off P-Chest altogether. Then nobody could say afterwards what had been put in when, and
  what lay there would have been taken for new. So it goes on counting, and everything counts as settled (`prank_logic.js`
  `settle()`, option `off`). The random worlds of `once.test.mjs` switch now, too, also while nobody is near, and sometimes they close at
  that very moment: that found that the chests were saved later than the switch. A world closed in between remembered that they were on
  again, but not that what lay in them was safe. Now both are saved in the same tick.
- **"Chomp!"** goes to everybody within 16 blocks, as far as the snap is heard, without asking who sees the chest: a caption to a sound.
  The 16 came from the documentation; measured since, with the game's own sound recorded: there at 15.5 blocks, silence at 16.5.
- Faults put in on purpose: 23, each noticed by at least one test of `npm test`.
- **The review** (four readers, each finding tried by somebody else: 25 findings, 23 of them right) found nothing wrong with the switch, also
  not in 4,000 random worlds of its own. One line was wrong: after a stay with 0.6.3 the status command could say "switched off, 1 stack(s)
  waiting". The rest were tests and papers: the chain of the switch was said to play a world without the add-on and didn't (now it does,
  and in the stay with 0.6.3 something is put in and the delay changed); the scripted player's test held by a single tick when played alone;
  nothing in `npm test` noticed when whoever stands at a chest has to wait for its next look after the switch, or when P-Chests are switched in
  the first seconds after a load. And the stand-in for the game now fails for a player who has left, as the game may.
- **The words, read cold** (five readers with nothing but the pages, eighteen languages between them, then judges with the code): everybody
  understood the switch. But the readers of English, Russian and Ukrainian, independently, took "safe until you take it out" to mean that a
  thing goes bad the moment it is taken out. That line was new, so it could be said anew, in all 19 languages: "When you switch P-chests back
  on, what's already in them stays safe. Only what you put in later gets worse." The same turn stands in two released lines (`how.3.joined`,
  `safe.joined`); whoever reads those has just read what happens when a thing is put back, and nobody stumbled there: left. Three Russian
  lines of 0.5 that no Russian would say ("через задержку", "просроченное меняется") are better now; the owner saw them before the release.
- **The new sentence, read cold again** by a reader who knew nothing of all this, on both pages it stands on, in 18 languages: what lies in the
  chests by then is safe, also what was put in while they were off; what is put in later, or taken out and put back, gets worse; nobody would
  switch them on to save something. Asked what could still be misread, the reader named one thing everywhere: with three switches on the page
  of the settings, "P-chests" could mean all three kinds. It stays: that is what the P-Chest is called in the whole book, and the other two
  never make anything worse. The other remarks were a matter of taste, or a word the file uses everywhere (Indonesian "turun tingkat").
- **On a real screen, 19 languages:** the seven pages with something new, photographed in the retail game (`tools/client-emu/languages/`).
  Nothing is cut off, no label breaks into two rows, no letter in the thin font where the pixel font has it. The first round had caught nine
  pages too early, half a window or the page before, because the test servers started just then: `shoot.py` now waits until something new
  stands there and stands still.
- **Clips with the game's own sound** (`tools/client-emu/record.py`): the three clips were silent, and we had believed that an emulator can't do
  better. Android's own recorder can. They were filmed again with 0.6.4, picture and sound from one take. (Then the bite changed, see below: the clip of
  the P-Chomper was filmed once more, four bites in a row.)
- **The quick tests on GitHub** (`.github/workflows/check.yml`): on every push and pull request a clean Linux machine runs the type check and
  `npm test` and builds the file twice. No game server there, nothing is published, and it may only read the repository.
- **CurseForge, 2026-12-30:** the Issues tab leads to our GitHub (before: none).
- **"The biting chest works badly, and not always"**, the owner wrote on the afternoon of 2026-12-30, when 0.6.4 was all but ready, and that a friend would like the
  chest to run after people now and then. The release waited for the first; the second is a thing of its own, for a later version.
  - *In the game itself:* eight taps on one P-Chomper, one bite. That was the rule, not a fault: after a bite 5 to 20 minutes of peace from all of them, kept
    over restarts. All our tests knew the rule, and so did the texts; nobody who plays does.
  - *An audit* (one reader with the real scripts in the model of the game, 300 children for every way to play) found 17 causes and weighed four other rules
    against each other; the table is in `docs/v0.6-DESIGN.md` §2. What it came down to: no hidden timer; what you see decides.
  - *Three faults it met on the way:* the peace was written down before the snap, so whoever walked away in that half second had it without a bite; the
    press that places the chest wasn't known for one, and could bite; quick taps could count as one press without end on a device that never says a press is new.
  - *The review of the new rule* (eight readers, 28 findings that held) met the same kind of fault again, in our cure: whatever a press had touched before the
    chest counted as its answer, "it opens". So a finger that slipped off the chest for a tick and came back opened it without a bite, and so did one that came from the floor
    or hit the seam of a double chest, where the game reports the block behind. Now a press keeps the answer it got, and gets its first one from the first chest it is over.
    The random worlds play presses that slide on and off since then (24 worlds: 340 of them), and found one more, older and very rare: an eye that comes out in the very tick
    in which a chunk returns could be drawn narrow over a double chest.
  - *The bite itself was too weak*, most of all in Creative, where most people try it: no jolt there, no push while flying, the mouth wide open for a fifth of a
    second and a small "Chomp!" above the hotbar. Now it is wide open for twice as long and lunges, the word stands in the middle of the screen, and
    the picture jerks in every game mode.
  - *Filmed in the retail game* (1.26.71.1, on a server): Survival and Creative, three taps in a row each, a chest on top, the normal half of a double chest. It
    bites every time, and the next tap opens it.
- **The file** (sha256 e52d9eac…, built from 7c306a0 on 2026-12-30; what it was tested with is what gets released):
  - *the release set*: 39 of 39 runs, 5,080 checks and 400 random worlds, on servers 1.21.100.7, 1.26.13.1, 1.26.66.1 and 1.26.71.1;
  - *imported into the retail game* (Android, 1.26.71.1, emulator), in English and Russian: a new world in Creative and one in Survival, all three chests taken out of the book
    and placed, sixteen taps on a closed P-Chomper with sixteen bites and each time the next tap opened it, bone, double chest, a chest and a stone on top, P-Chests switched off and
    on again; worlds that had been played with 0.5.2 and with 0.6.3 updated to it, with contents, timers and settings as they were;
  - *photographs* of the four pages the new bite changed, in 19 languages: nothing cut off, the pixel font everywhere.
  - *the papers of the release day*, read by four more readers (19 remarks that held, 2 that didn't): nothing about the add-on itself. The README was wrong about the
    bone, the picture of the chest check showed a delay nobody has, the checklist deleted old pictures too early, and the release script would have stopped half way.
  - Nobody has tried an iPad, a console, Windows, a Realm, Vibrant Visuals, the sounds by ear or two people in one world.
- **The chase** (the friend's wish) isn't part of 0.6.4. It is a draft on a branch of its own, `feat/p-chomper-chase`, with a design paper `docs/v0.7-DESIGN.md`: a small chest
  with teeth hops out of the big one, runs after whoever walks off, nips without harm and goes home. Whether it is built is the owner's decision.
- **The last look before the tag** (2027-01-01; the owner's word was "check it and release it"). No new version of the game since; the everyday set once more,
  16 of 16 runs. The two last changes of the bite (7034424, 40f783f) had come after the review of the bite, and nobody but their author had read them: four
  readers did now, with their own models of the rules, more than 25,000 random worlds and evenings with other seeds, and some sixty faults planted in copies (the tests
  noticed all but four, which change nothing or a few ticks). Nothing was worth holding the release for. **What they found is for the next version**, all of it rare:
  - *Two P-Chests paired by something nobody saw can make things worse a second time.* Three in a row, 14+15 a double one, 16 alone. The add-on is taken out of the world with
    P-Chests left on, somebody breaks 15 and sets a chest there again, which now pairs with 16; or a command replaces it within one tick. The record of 15 still says 54
    slots, so nobody notices a change of size, and if it is the younger one it wins: what lies in 16 looks new. 0.5.1, 0.5.2 and 0.6.3 do it too. The cure, tried on a copy, in
    `processChest`: when two records meet without anybody having placed a chest and one of them says another size, forget `half` in both and begin anew. Its sibling, where the
    new neighbour is a normal chest, stays: no record could tell.
  - *Whoever sneaks with the button down for three seconds and lets go of Shift in just the tick in which the answer runs out* is bitten (2 to 5 ticks of every 60). In
    `elsewhere` of `bite.js`, as long as they sneak, `since` should be now.
  - *After "Chomp!" the titles of a map that had set its own times once* come with the game's usual times: our word has overwritten them, and nobody can read what they
    were. Without the reset they would all be gone after a second. To be filmed: whether the reset takes another add-on's subtitle off the screen.
  - *In the tests:* `kinds_life.mjs` asks what an older version has left behind (`between()`) before it looks whether anything was touched; the other way round it raises no
    false alarm in worlds 496 and 895. And a `try` around the first tick of a bite would keep a line out of the log when the chunk goes in that very tick.
- **Released on 2027-01-01** after one report to the owner with every new line and a recommendation, and their yes: `dist/release-0.6.4/release.sh` (rehearsed on
  copies before) pushed the branch, waited for the check on GitHub, merged it into `main`, set the tag, published the file and compared what GitHub hands out
  with the tested one. Nobody had run this file on an iPad or a console by then, and the store page says so.
- **CurseForge**, the same morning, in the order of 0.6.3: three new pictures in the places of the old ones, the new description with a first line about the
  review, then the file downloaded from GitHub. Approved within five minutes (id 10800183), two minutes later on MCPEDL too; the file both hand out is the tested one. Then
  the first line came off, and the public page was compared with `description.md` word for word. MCPEDL showed the new description three and a half hours after its last change; then the three
  old pictures were deleted, and a minute later they were gone there, too. What the console taught: `store/curseforge/CHECKLIST-ru.md` §9.

## v0.6.3 (2026-12-28/29): the one meant for everybody
The owner's order of 2026-12-28: take over what Codex had made of 0.6.2, check it independently, and bring 0.6 to a finished release.
src/ had to change, so the published 0.6.2 stays what it is, a beta, and the release is 0.6.3.
- **The review** (ten fresh pairs of eyes, each finding tried by somebody else: 53 findings) and what came of it, `docs/v0.6-DESIGN.md`
  §5 and §8. The big one is older than 0.6 and ours, not Codex's: in the tick in which a chunk with an entity in it comes back from the
  disk, a double chest mostly reads as two single ones. A P-Chest that had its once-a-second look in that tick believed that its other
  half was gone, and a second later took everything in it for newly put in: things got worse again that had had their turn, and so
  did things that had been safe in a joined normal chest. Every version before 0.6.3 does it. Now `otherHalfGone()` in `main.js`
  believes it only after a second, unless somebody has told it (broken, blown up, pushed).
- **Codex's search for the other half by its place in the row** (`blocks.js`) is right and stays; it was rewritten: it reads less (a
  storage hall of 1,020 double chests in rows of 60, one half of each a P-Chest: 6,018 calls into the game in a tick in 0.5.2, 24,553 in
  0.6.2, 3,009 now; both halves P-Chests: 9,722, 43,389 and 7,171), also knows a row
  that goes on for more than 32 blocks both ways (0.6.2 waited there for good while the double chest beside it held the very same things,
  and the chest check said "isn't loaded yet"; now only two P-Chests side by side do), and compares what lies in the chests, so that a
  chest turned or cloned by a command misleads it far less.
- **The rewrite was reviewed in its turn** (ten readers again, 32 findings, 29 of them right): a piston at work beside a double chest told it
  that its other half had gone; the chest check of a P-Shuffler didn't say that it can't tell its other half; its hint could come behind
  the next window; with a full hotbar the chest from the book lay somewhere in the inventory. All put right.
- **Random worlds that keep their own books** (`tests/unit/once.test.mjs`) then showed what no reader had seen: when the game or a command
  pairs or parts two chests, the scripts took what lies where for a sign of which half is theirs, and with the same things in both halves
  that went wrong. Now they begin anew when nobody can say (`docs/v0.6-DESIGN.md` §5). 0.5.2 and 0.6.2 break the rule "worse once for each
  time somebody put it in" in 191 of 200 such worlds (rare things happen in them all the time), mostly for the reason above; 0.6.3 in none of
  4,000. The last word had the comparison with 0.5.2 in 400 worlds instead of the 40 of `npm test`: something put in in the very second in which
  the other half goes was spared, for the scripts doubted their own record. So a record of 0.6.3 says that it is certain (`"c":1`); those of
  older versions don't, and are doubted. Eighteen faults put into copies of the scripts on purpose, one at a time: each is noticed by at
  least one test of `npm test`.
- **The P-Book**: a chest taken out of it is in the hand at once; in Creative the recipe of the two new chests has a page of its own; whoever
  isn't a visitor may take one. Two new lines in every language (`book.craft`, `book.btn.craft`).
- **The words**: five readers who had nothing but the pages, eighteen languages between them, then a judge with the book, the code and
  the game's own words: 69 lines in 15 languages put right, three in English and Russian (`QUESTIONS.md`: approved by the owner on 2026-12-29).
- **The bots** (`tests/e2e/bot/`) play in a world that is Creative by itself, and wait in the server's time instead of their own: on a busy
  computer a server's second lasts two, and scenes failed that were right.
- **The comparison with 0.5.2** (`same_as_released.test.mjs`) is strict again. Codex had let it overlook one difference, a time that was
  written once more than before; that was harmless (nine lines in 900 worlds), and with the rewritten search it isn't needed.
- **The P-Chomper's eye** never came out for somebody who stood at certain angles to the chest (473 of 780 places all around it), in 0.6.0
  and in both betas: `getBlockFromRay` counts the blocks a ray enters, not its length, and the scripts had given it the length. Found on
  the film set for the store pictures, not by a test: every test had stood straight in front. Now both looks count blocks
  (`blocksEntered()`), and a test stands at all 780 places.
- **No command switches the verbose log on any more**: CurseForge wants no debugging commands in a published file. One that an older
  version left on can still be switched off.
- **The store page was written anew**, twice, after cold reads with nothing but the page (as a player, as a parent, as a regular of such
  pages). The first round found the gaps, the second compared it with a shorter edition, and all three took the shorter one: what decides
  (achievements, any 26.x, where it has been tested) has to stand before the download. The pictures were taken once more in the retail game.
- How it was tested: `docs/v0.6-DESIGN.md` §10.
- **Released on 2026-12-29** after one report to the owner with a recommendation and their yes: `dist/release-0.6.3/release.sh` (rehearsed on a
  clone before) pushed the branch, merged it into `main`, set the tag, published the file and compared what GitHub hands out with the
  tested one. Nobody had run this file on an iPad or a console by then, and the store page says so.
- **CurseForge**, the same evening: ten new pictures, the new description, then the file downloaded from GitHub (same sha256), in this order,
  because whoever reviews the file compares it with the page. It was approved within seven minutes (id 10728185). Until then the description began
  with a line that said so, and the Summary was the old one. MCPEDL showed the new description six and a half hours after the last change
  of the page; then, on 2026-12-30, the eight old pictures were deleted. How it was done, with the address of every picture:
  `store/curseforge/CHECKLIST-ru.md` §3, §7, §8.

## v0.6.2-beta (2026-12-26, by Codex)
Published on GitHub as a pre-release at the owner's word (tag `v0.6.2-beta` on 2dac7a8; sha256 of the file 50f82fd9…).
How it came about: on the tablet the new chests couldn't be found. 0.5.2 has none, and the LAN server for playing
(`prankchest-play`) ran 0.5.1. Codex audited the project, agreed the changes with the owner, made and tested them on branches of its own.
On top of the six small things below: the version in the title of the P-Book, a hint on its first page, buttons that hand out the three
chests in Creative, the recipes of the new chests in Survival, all of it in 19 language files; two full double chests with the same
things side by side are told apart (before, what was inside could get worse once more); a P-Shuffler notices a quick hand and, where the
game says so, a chest that is closed (`blockContainerClosed`); `tools/playtest/start.sh` shows which version the play server runs. Its
own results: 214 unit tests, the 14 runs of `all.mjs` (2,269 checks), a world of 0.6.1 taken over (82), two times 400 random worlds. Not
done by it: the release set, the retail game, an iPad.

## v0.6.1 and v0.6.2 (written 2026-12-24, before 0.6.2 was built)
**v0.6.2** — in src/ since 2026-12-24, not built, not handed out: six small things in the P-Book (below). It waits for what
people find in **0.6.1, the public beta**: GitHub pre-release `v0.6.1-beta` since 2026-12-24 at the owner's word. "Latest" is
still v0.5.2, CurseForge and MCPEDL have 0.5.2. 0.6, started 2026-12-22 (branch `feat/v0.6-new-chests`, not pushed), is a
chest that bites and a chest that shuffles. Design `docs/v0.6-DESIGN.md` (**second edition after a critique by fresh eyes:
one block, one habit; the bite costs no health; §12 = what fell out and why; §13 = what the owner decided: both chests with
our own pictures, bites everybody once and now and then later, P-Chomper «P-кусака» / P-Shuffler «P-путаник», the bone**). In
src/: one base for all kinds of chests, the two new ones with their items, recipes, records, drops and pistons, their habits
with the picture, their pages and switches in the P-Book, the chest check, the line after an update; P-Chests behave as in
0.5.2 (the few exceptions: top of the design).
- **The file of the beta:** `dist/PrankChest-v0.6.1.mcaddon`, sha256 b4351023…, with the owner since 2026-12-24 in place of
  0.6.0, the trial build of the day before (sha256 5b5efae0…). The tag `v0.6.1-beta` is on ae28702: the source of that file
  and nothing but documents on top (sheet, notes, where the README sends people), so a build from there gives the very file.
  The tags `v0.6.1-internal` and `v0.6.0-internal` stay on this computer. What the beta brings goes into 0.6.2 as long as no
  file 0.6.2 has been handed out; from then on any change in src/ is 0.6.3: a game that has a 0.6.2 refuses another one.
- **Done before:** reviews by fresh eyes, everything they found fixed; the release set of tests on the source of 0.6.1 (below).
  On a server a world of 0.6.0 is taken over by 0.6.1 without a loss, also with both on, either one on top, and back
  (`two_versions.mjs --trial=…`).
- **The very file in the retail Android game** (26.71.1, 2026-12-24, some hours after it was handed over: another session had the
  emulator): import, a new world, points 1 to 11 of the sheet of that time, the P-Book in English and Russian, the new woods and stones in a
  P-Chest, and a world of 0.6.0 updated by point 18 without a loss. Nothing is broken (§10 of the design). Not with 0.6.1, only
  with 0.6.0, where they are the same: the crafting table, and in the book Tips, the list of delays, the question before a reset and
  eight of the nine tables. The scripts of the walk lie in `walk/` beside the emulator's SDK, not in git.
- **What 0.6.2 has that 0.6.1 had not** (2026-12-24, «Да, поправь все шесть мелочей в 0.6.2»; table: `QUESTIONS.md`): six small
  things in the P-Book, most as old as the book. The sound switch has two pictures of our own (`textures/prankchest/sound_on`,
  `sound_off`: the game's own pair looked the wrong way round); "Tools and weapons" has a row for the ordinary pickaxe (the unit
  test took it for covered by the note); "added to a stack *that has changed*" (`how.2.topped`, a new key: the old line was only half
  true; `how.2.added` stays at the end of the files); "your chests" in step 4 of the update; Russian: «ждёт», three dashes.
  Tested the same day from the source, there is no file yet: the 208 unit tests; the 14 runs of `all.mjs` on four game versions, all
  passed (two of them only when repeated: on a busy computer their servers hadn't started within a minute); a world of 0.6.1 taken
  over by 0.6.2 on 1.26.71.1, with both on and back (82 checks); on the retail client the changed pages in all 19 languages (95 photographs), and in the real book
  the switch by finger: picture, label and chat line change together. The 17 translations of the two reworded lines: readers who
  had nothing but the page, then a judge with the book and the code: no fault. The photographs found one in Simplified Chinese,
  a full stop alone on a row: `version.step4` is shorter in both Chinese files, `how.2.topped` in the Simplified one. A review by
  four fresh pairs of eyes found nothing wrong in what the add-on does, but gaps around it, closed since: the version for server lists
  in the README, the half-true sentence about stacks in three documents, and unit tests that missed seven rows and all four notes of
  "What becomes what", swapped sound pictures, and a language still on the old line.
- **What 0.6.1 has that 0.6.0 had not:**
  - two sentences of the P-Chomper's page say exactly what the game does, in all 19 files, at the owner's word (2026-12-23): with the
    bone *you* won't be bitten (whoever tapped, nobody else), and a *block* on top keeps it quiet (a thrown item doesn't);
  - other lines of that page in French, Polish, Indonesian, Ukrainian, Turkish and Simplified Chinese are shorter, or exact again
    (only somebody *near* the chest holds the eye back);
  - all 33 new texts were read once more in 18 languages by somebody who had nothing but the text, compared with what the game does,
    and held against the code sentence by sentence: ten more lines in eight languages corrected (mostly a missing subject). What was
    knowingly left as it is: §8 of the design;
  - the 113 older texts (0.5.2 and before) were read and compared that way for the first time: eleven lines in nine languages corrected. Seven said
    that nothing happens far from *you*, four of them that it goes on as soon as *you* come back: untrue with somebody else near the
    chest (the chunk counts). Both Chinese ones could mean that what lies in the P-chest is safe as well; a Ukrainian line didn't say
    what was joined, an Indonesian one had no beginning. The unit test now also holds the update steps against the game's buttons
    "Activate" and "Remove", and no row of the P-Book may begin with a dash (a no-break space before it, in three lines);
  - then they were held against the code as well. Three promised what an ordinary game proves wrong, and say it exactly now, in all
    19 files, at the owner's word (2026-12-23, "Делай как предлагаешь"; `QUESTIONS.md`): what is put in gets worse *and some things
    vanish* (`how.2.worse`, `how.2.worse_any`; every fifth kind, 319 of 1,655 in 1.26.71.1), and what lay in a joined normal chest
    is safe *until it is taken out* (`how.3.joined`, `safe.joined`). These and `how.3.far` (untrue in seven translations) got new
    keys: under the old ones a world updated the usual way, where the old resource pack stays on top, would never show them. The old
    keys stay at the end of the files with the same text (`CORRECTED` in `languages.test.mjs`). With them seven lines that only read
    badly: six Russian ones (one of them, `wbw.tools.note`, in English, Polish, Ukrainian, Indonesian and Turkish too) and the
    English one about the eye; `how.2.again` followed in French, Ukrainian, German and Chinese ("a step worse *again*" had lost its
    first step). For the 16 translations two wordings of every line were read by somebody who saw nothing but the page, the chosen
    ones once more by others. Knowingly left: §8 of the design;
  - code, four small things: the chest check rounds the time for which P-Chompers leave somebody alone down, not up (`roughly()`), and
    counts every stack that won't change again, also what no rule touches (grass blocks, shulker boxes); a P-Book that was promised
    ("as soon as there is room") comes after a restart too, once, and to an operator who was promised the first one when another was
    quicker (`prankchest:book_waits` on the player); the rules know the woods and stones that came after 1.26.13 (poplar, cinnabar,
    sulfur, worked calcite, chiseled soulshale: they became grass blocks). A game without those keeps its scheme signature;
  - tested: the release set (31 runs, four game versions) on 5b04fb3, the source of 0.6.1, all passed (2026-12-24). Every line
    that changed after 0.6.0 and that a player can see was photographed on the retail client in the emulator (2026-12-23, 57 pages
    and, with the ten lines, 89 more; `tools/client-emu/languages/`), except the Russian hint for a wrong delay: nothing cut off, no
    row that begins with a full stop, a comma or a dash, the switch in sight on every operator's page. With the resource pack of 0.5.2
    above ours the English book shows the corrected lines, and the merely reworded ones as they were, as meant.
- **Next:** what the owner, the beta tester and whoever takes the beta from GitHub find with 0.6.1 (`docs/v0.6-BETA-TEST-ru.md`,
  Issues); it goes into 0.6.2, which is built only then (the owner, 2026-12-24). Its notes then also say what changed since the
  beta. The English and Russian texts are approved (2026-12-23): they don't change without the owner. 16 more languages follow them (translated, read by somebody who saw
  the translation before the English, the corrected lines once more by a third; no native speaker): a text that changes has to
  change in all of them. `npm test` says "todo 1" while a new text is still English somewhere, and fails when a released line, in any
  language, gets another text under its old key (a mere rewording: into `tests/unit/reworded.json` as well); it can't see a
  translation that stayed behind when a line was reworded. The sheet tells whoever updates a world to remove the old *Prank Chest
  Resources* too, or its texts win: keep that in the next one. Then the store page (drafts in `dist/drafts-0.6/store/`), a review with the lenses
  store and store-policy, the release set again, the line "Tested on … Not checked: …" in the notes, the owner's OK.
- Films and drafts for the owner: `dist/drafts-0.6/` (gitignored). The drafts the first films were made with, a film director and a
  yard to try both chests by hand are gone from the tree: `git archive 2747a75 drafts/v0.6 | tar x -C <somewhere>`.

## The released versions
**v0.5.2** — released 2026-12-22 at the owner's OK: GitHub release `v0.5.2` (**Latest**; tag on the merge commit of
`feat/v0.5.2-safe-update` into `main`), asset `PrankChest-v0.5.2.mcaddon` (sha256 dd507547…, the very file of the update
rehearsal on retail 1.26.71.1). Two versions in one world do no harm any more, the version in the packs' names and
descriptions, update steps in the P-Book, 16 new language files; GitHub and store texts in English only, listing the
in-game languages; the pack icon stays and is the store avatar too. Design and **rules every later version must keep**:
`docs/v0.5.2-DESIGN.md` (§6); notes `docs/v0.5.2-RN.md`. Any fix now becomes 0.5.3.
**CurseForge:** the same file (id 10520755) was approved within about 5 minutes and is live since that night, with the new
description and avatar; MCPEDL offers it too and shows the changelog as "Latest changes".

**v0.5.1** — released 2026-12-12 at the owner's OK after the beta tester's pass: GitHub release `v0.5.1` (tag on the merge
commit of `feat/v0.5-book-settings` into `main`, `--no-ff --signoff`), asset `PrankChest-v0.5.1.mcaddon` = the very file of the pre-release `v0.5.1-beta` (sha256 15bf1c1e…; tag `v0.5.1-beta` on 2533668, same src/). Design
`docs/v0.5-DESIGN.md` (all 4 owner decisions taken 2026-11-29: Script API 2.1.0 / Bedrock 1.21.100+; the P-Book's rules
pages for anyone holding it, delay/settings/counters/chest check for operators only; vanilla written-book icon; delay
presets + custom), notes `docs/v0.5.1-RN.md`. 0.5.0 was the internal test build; the owner bumped it to 0.5.1 on
2026-12-12 (devices that saw 0.5.0 keep it otherwise). The build guard refuses a changed src/ under a tagged
version. **CurseForge:** project "Prank Chest" (id 1871047, slug `prank-chest`, Addons → Multiplayer +
Vanilla+, Survival, Apache-2.0, distribution to 3rd party allowed for MCPEDL) created 2026-12-12 at the owner's OK; the
file "Prank Chest 0.5.1" (the same sha256 15bf1c1e…, Release, game versions 1.21.100 … 26.70) and 9 real-game images;
approved and live, also on MCPEDL (mcpedl.com/prank-chest/). The page texts and images are `store/curseforge/` (checked
for facts and the Anti-Griefing rule).

**v0.4.0** — the first working version: tag `v0.4.0-beta` (GitHub pre-release) and then tag `v0.4.0`
(GitHub release marked **Latest**, with publish fixes: README warning/install guide, Mojang disclaimer, contact
email, icon watermark removed, manifest `metadata`, zip permissions) on 2026-11-28, at the user's request before
the remaining in-game checks (`QUESTIONS.md`). v0.2.0 never worked in game (see `docs/v0.3.0-RN.md` for why).
Publishing: README must keep the disclaimer "NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH
MOJANG OR MICROSOFT." and the public contact kvadrage@gmail.com (given by the user for that). License Apache-2.0
(user kept the recommendation). Planned channels: CurseForge (→ MCPEDL); Marketplace is partners-only.
Notes: `docs/v0.4.0-RN.md` (v0.4), `docs/v0.3.0-RN.md` (v0.3.0–v0.3.3).
New work: a feature branch off `main`; commits with `git commit -s` (the user wants Signed-off-by on everything pushed).

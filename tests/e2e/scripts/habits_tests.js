// What the chests that bite and shuffle do (bite.js, shuffle.js, eyes.js, face.js): whom, when, and that it costs nobody
// anything. With simulated players, who tap with something in the hand: with bare hands the game doesn't tell the scripts about
// them. What a real client sees of it is checked by the bots (bot/run_kinds.mjs).
//
// e2e_tests.js brings the helpers. The area is that of kinds_tests.js (z 32–63), which has left it empty.
import { world, system, Player, ItemStack, ItemLockMode, BlockPermutation, Direction, GameMode, EquipmentSlot, EnchantmentType } from "@minecraft/server";
import { __internals as PC, stats } from "./main.js";
import { KINDS } from "./kinds.js";
import { RULES, blocksEntered } from "./habits.js";
import { picture, rearrange } from "./pictures.js";
import { FACE } from "./face.js";
import { clock } from "./clock.js";
import { bars, titles } from "./kinds_tests.js";

const CHEST = "minecraft:chest", STICK = "minecraft:stick", BONE = "minecraft:bone", AXE = "minecraft:iron_axe";
const YOU = "prankchest:you";
const Z = 32; // the first row of the area
const json = JSON.stringify;

/** Every tap the scripts have heard of, and whether the chest stayed shut. */
const taps = [];
world.beforeEvents.playerInteractWithBlock.subscribe((ev) => taps.push({ id: ev.player.id, shut: ev.cancel, first: ev.isFirstEvent, sneaks: ev.player.isSneaking, tick: system.currentTick }));
/** Everybody who was hurt. */
const hurts = [];
world.afterEvents.entityHurt.subscribe((ev) => hurts.push({ id: ev.hurtEntity.id, damage: ev.damage, cause: ev.damageSource.cause, tick: system.currentTick }));
/** Everybody whose picture jerked, and everybody whose game got its own times for titles back: the command, and whether the game took it. */
const shakes = [], timesBack = [];
const runCommand = Player.prototype.runCommand;
Player.prototype.runCommand = function (command) {
    const done = runCommand.call(this, command);
    if (command.startsWith("camerashake")) shakes.push({ id: this.id, command, done: done.successCount });
    if (command === "title @s reset") timesBack.push({ id: this.id, done: done.successCount });
    return done;
};

export function habitTests({ test, check, info, sleep, waitFor, cmd, block, container, key, spawnSim, dropSim, dropSims, useOnFloor, put, chat, hasKey, FLOOR_Y, Y }) {
    const dim = () => world.getDimension("overworld");
    const faces = () => dim().getEntities({ type: FACE }).map((e) => ({ x: e.location.x, y: e.location.y, z: e.location.z, act: e.getProperty("prankchest:act"), wide: e.getProperty("prankchest:wide"), facing: e.getProperty("prankchest:facing") }));
    /** What the picture over the chest at x, z does; undefined = there is none, or it is so new that it doesn't show yet. */
    const act = (x, z) => faces().find((f) => f.act !== "none" && Math.abs(f.x - x - 0.5) <= 0.5 && Math.abs(f.z - z - 0.5) <= 0.5)?.act;
    /** Which entity that picture is. */
    const pictureId = (x, z) => dim().getEntities({ type: FACE }).find((e) => Math.abs(e.location.x - x - 0.5) <= 0.5 && Math.abs(e.location.z - z - 0.5) <= 0.5)?.id;
    const health = (p) => p.getComponent("minecraft:health").currentValue;
    const you = (p) => JSON.parse(p.getDynamicProperty(YOU) ?? "{}");
    const trick = (x, z) => PC.tricks.all.get(key(x, Y, z));
    /** As if they had never met one of these chests: none of them owes them an opening, or knows them with a bone. */
    const forgetAll = (p) => {
        p.setDynamicProperty(YOU, undefined);
        for (const { mood } of PC.tricks.all.values()) for (const who of [mood?.lets, mood?.licked]) who?.delete(p.id);
    };
    /** As if it had just bitten them: the next tap opens it. It only knows who it is once somebody has come near. */
    const letsIn = async (p, x, z) => {
        await waitFor(() => trick(x, z)?.mood, 40, 1);
        trick(x, z).mood.lets.set(p.id, system.currentTick + RULES.lets);
    };
    const clean = async () => {
        dropSims();
        cmd(`tickingarea add 0 -64 ${Z} 95 -40 ${Z + 31} pc_kinds true`); // fails harmlessly if it is there already
        await waitFor(() => [0, 48, 95].every((x) => [Z, Z + 16, Z + 31].every((z) => block(x, FLOOR_Y, z))), 600, 10);
        cmd(`fill 0 ${Y} ${Z} 95 ${Y + 4} ${Z + 31} air`);
        cmd(`fill 0 ${FLOOR_Y} ${Z} 95 ${FLOOR_Y} ${Z + 31} stone`);
        await waitFor(() => PC.registry.size + PC.tricks.all.size === 0, 80, 5);
        PC.settings.worse = PC.settings.bite = PC.settings.shuffle = true;
    };
    /** Somebody who stands two blocks in front of the chest at x, z and looks at it. */
    const stand = (name, x, z, mode) => spawnSim(name, x, z - 2, 0, mode);
    const at = (p, x, z, yaw = 0) => p.teleport({ x: x + 0.5, y: Y, z: z + 0.5 }, { rotation: { x: 0, y: yaw } });
    /**
     * One tap on the chest at x, z. Whoever sneaks holds an axe: with most things in the hand the game opens nothing then.
     * The game lets a simulated player tap again only ten ticks later; two quick taps are played by the bots (run_kinds.mjs).
     * `still`: they don't turn their head to it, as with a phone or a controller. (Without it a simulated player goes on looking
     * at the chest when they take a step or sneak, so the view changes with every move.)
     * @returns {Promise<boolean | undefined>} did it stay shut? undefined = the scripts didn't hear of it
     */
    async function tap(p, x, z, { sneak = false, item = sneak ? AXE : STICK, face = Direction.North, still = false } = {}) {
        p.isSneaking = sneak;
        p.setItem(new ItemStack(item, 1), 0, true);
        if (!still) p.lookAtBlock({ x, y: Y, z });
        await sleep(1);
        const n = taps.length;
        p.useItemInSlotOnBlock(0, { x, y: Y, z }, face, { x: 0.5, y: 0.5, z: 0 });
        await sleep(2);
        try { p.stopInteracting(); } catch { /* */ }
        const heard = taps.slice(n).find((t) => t.id === p.id);
        if (!heard) throw new Error(`${p.name}: the scripts haven't heard of the tap`);
        if (heard.sneaks !== sneak) throw new Error(`${p.name}: ${sneak ? "meant to sneak, but stood" : "meant to stand, but sneaked"} at the tap`);
        return heard.shut;
    }
    /**
     * With the window open they look away from the chest, as one can with a mouse or a controller in the first moment: a
     * second after the tap the scripts remember where they look, and only what differs from that is "closed". Without it every
     * check that something waits for the open window would pass because somebody looks at the chest.
     */
    const lookAway = (p) => p.teleport(p.location, { rotation: { x: 0, y: 100 } });
    /**
     * They close the window and turn away: the scripts compare with where they looked a second after the tap. To the
     * north, away from the whole row of chests: along the row they would look at the chests of the others.
     */
    async function close(...players) {
        await sleep(RULES.held + 14);
        for (const p of players) p.teleport(p.location, { rotation: { x: 0, y: 180 } });
        await sleep(4);
    }
    /** …and a second later they could read something: what is said before that would be hidden behind the next window. */
    async function closeAndRead(...players) {
        await close(...players);
        await sleep(24);
    }

    test("the bite: what the first tap does, and what it costs", async () => {
        await clean();
        chat.on(true);
        const x = 6, z = Z + 12, sim = stand("pc_bitten", x, z);
        put("bite", x, z);
        container(x, Y, z).setItem(3, new ItemStack("minecraft:diamond", 5));
        for (const [slot, id] of [[EquipmentSlot.Head, "iron_helmet"], [EquipmentSlot.Chest, "leather_chestplate"]]) sim.getComponent("minecraft:equippable").setEquipment(slot, new ItemStack(`minecraft:${id}`, 1));
        const worn = () => [EquipmentSlot.Head, EquipmentSlot.Chest].map((s) => {
            const it = sim.getComponent("minecraft:equippable").getEquipment(s); // kept: a component dies with its item
            return it?.getComponent("minecraft:durability")?.damage;
        });
        await sleep(20);
        const start = { ...sim.location }, before = { ...stats }, h = hurts.length, c = chat.list.length, t = system.currentTick, n = [titles, shakes, bars, timesBack].map((l) => l.length);
        const shut = await tap(sim, x, z);
        const seen = [], low = [];
        for (let i = 0; i < 40; i++) {
            const a = act(x, z);
            if (a !== seen.at(-1)?.[0]) seen.push([a, system.currentTick - t]);
            if (health(sim) !== 20) low.push([health(sim), system.currentTick - t]);
            await sleep(1);
        }
        check("it stays shut", shut === true && stats.bites === before.bites + 1 && !PC.viewers.has(sim.id), { shut, bites: stats.bites - before.bites });
        check("a picture with teeth stands there for about a second, then it is a chest again", seen.length === 2 && seen[0][0] === "bite" && seen[1][0] === undefined && seen[1][1] - seen[0][1] >= RULES.show - 3 && seen[1][1] - seen[0][1] <= RULES.show + 3, seen);
        const hurt = hurts.slice(h).filter((e) => e.id === sim.id);
        check("one jolt of half a heart, and at no moment a heart is missing", hurt.length === 1 && hurt[0].damage === 1 && hurt[0].cause === "magic" && !low.length, { hurt, low });
        check("«Chomp!» in the middle of the screen, once, and the picture jerks", titles.length === n[0] + 1 && hasKey(titles.at(-1), "prankchest.bite.chomp") && bars.length === n[2]
            && json(shakes.slice(n[1])) === json([{ id: sim.id, command: `camerashake add @s ${RULES.jerk.join(" ")} rotational`, done: 1 }]), { titles: titles.slice(n[0]), shakes: shakes.slice(n[1]), bars: bars.slice(n[2]) });
        check("…and once the word is gone, the game has its own times for titles back", json(timesBack.slice(n[3])) === json([{ id: sim.id, done: 1 }]), timesBack.slice(n[3]));
        check("worn armour is as good as before", json(worn()) === "[0,0]", worn());
        const back = start.z - sim.location.z;
        check("pushed back by one to two blocks", back > 0.8 && back < 2.2 && Math.abs(sim.location.x - start.x) < 0.2, { back });
        const said = chat.list.slice(c).filter((m) => m.player === "pc_bitten");
        check("it explains itself once", said.length === 1 && hasKey(said[0].message, "prankchest.hint.bite"), said);
        check("the world remembers that they have read it, and nothing else", json(you(sim)) === '{"v":1,"told":["bite"]}', you(sim));
        check("the things in it are where they were", container(x, Y, z).getItem(3)?.amount === 5 && container(x, Y, z).emptySlotsCount === 26);
        at(sim, x, z - 2);
        await sleep(5);
        const second = await tap(sim, x, z);
        check("the next tap opens it", second === false && PC.viewers.get(sim.id)?.x === x && stats.bites === before.bites + 1, { second });
        // every time, and without another word
        const c2 = chat.list.length, visits = [];
        for (let i = 0; i < 4; i++) {
            await close(sim);
            at(sim, x, z - 2);
            await sleep(5);
            const first = await tap(sim, x, z);
            await sleep(RULES.snap + 2);
            at(sim, x, z - 2);
            visits.push([first, await tap(sim, x, z)]);
        }
        check("closed and tapped again it bites again, every time, and the tap after that opens it", json(visits) === json(Array(4).fill([true, false])) && stats.bites === before.bites + 5, { visits, bites: stats.bites - before.bites });
        put("bite", x + 6, z);
        await close(sim);
        at(sim, x + 6, z - 2);
        await sleep(5);
        const other = await tap(sim, x + 6, z);
        await sleep(RULES.show + 5);
        check("another one bites them as well", other === true && stats.bites === before.bites + 6, { other });
        check("the hint isn't repeated", !chat.list.slice(c2).some((m) => m.player === "pc_bitten"), chat.list.slice(c2));
        chat.on(false);
        dropSim("pc_bitten");
        await clean();
    });

    test("the bite: whom it bites and whom it lets through", async () => {
        await clean();
        const z = Z + 12, wrong = [];
        /** What a tap comes to: "bite", "lick", or "open". */
        async function outcome(p, x, how) {
            await sleep(RULES.held + 1); // a new press
            const shut = await tap(p, x, z, how);
            return shut ? act(x, z) ?? "shut" : shut === false ? "open" : "the scripts didn't hear of it";
        }
        const expect = (what, is, should) => { if (json(is) !== json(should)) wrong.push({ what, is, should }); };
        /** Two taps, and the window open and closed again in between; nobody walks or turns their head. */
        const twice = async (p, x, one, two) => { const first = await outcome(p, x, one); await sleep(25); return `${first}, ${await outcome(p, x, two)}`; };
        // everybody has a chest and a place of their own, so they can all play at the same time
        const lanes = [
            ["bare", async (p, x) => outcome(p, x), "bite"],
            ["sneaking", async (p, x) => outcome(p, x, { sneak: true }), "open"],
            ["sneaking with a bone (nothing opens)", async (p, x) => outcome(p, x, { sneak: true, item: BONE }), "open"],
            ["a bone", async (p, x) => outcome(p, x, { item: BONE }), "lick"],
            ["a chest of ours in the hand", async (p, x) => outcome(p, x, { item: KINDS.shuffle.item }), "bite"],
            ["something on the lid", async (p, x) => { block(x, Y + 1, z).setType("minecraft:stone"); return outcome(p, x); }, "open"],
            ["a carpet on the lid, a bone in the hand", async (p, x) => { block(x, Y + 1, z).setType("minecraft:red_carpet"); return outcome(p, x, { item: BONE }); }, "open"],
            ["a carpet on the lid, and then it is taken away", async (p, x) => {
                block(x, Y + 1, z).setType("minecraft:red_carpet");
                const first = await outcome(p, x);
                await sleep(25);
                block(x, Y + 1, z).setType("minecraft:air");
                return `${first}, ${await outcome(p, x)}`;
            }, "open, bite"],
            // the P-Book says "a block" for a reason
            ["a thrown apple lies on the lid", async (p, x) => {
                const apple = dim().spawnItem(new ItemStack("minecraft:apple", 1), { x: x + 0.5, y: Y + 1, z: z + 0.5 });
                apple.clearVelocity();
                await sleep(20);
                const what = await outcome(p, x), l = apple.isValid ? apple.location : undefined;
                const there = l && Math.abs(l.x - x - 0.5) < 0.5 && Math.abs(l.z - z - 0.5) < 0.5 && l.y > Y + 0.8 && l.y < Y + 1.1;
                return there ? what : `${what}, and the apple isn't on the lid: ${json(l)}`;
            }, "bite"],
            ["creative", async (p, x) => { p.setGameMode(GameMode.Creative); return outcome(p, x); }, "bite"],
            ["the peace that 0.6.3 has noted for them", async (p, x) => { p.setDynamicProperty(YOU, json({ v: 1, calm: system.currentTick + 900 })); return outcome(p, x); }, "bite"],
            // a chest's lid opens under another chest, so there is nothing to keep it shut
            ...["chest", "trapped_chest", "ender_chest"].map((id) => /** @type {[string, (p: any, x: number) => Promise<string>, string]} */ ([`${id} on the lid`, async (p, x) => { block(x, Y + 1, z).setType(`minecraft:${id}`); return outcome(p, x); }, "bite"])),
            ["a memory nobody can read", async (p, x) => { p.setDynamicProperty(YOU, "?"); return outcome(p, x); }, "bite"],
            // with a phone or a controller nothing turns the head between two taps: whoever taps again has closed it
            ["opened, and from the same spot a bone", (p, x) => twice(p, x, { sneak: true }, { item: BONE }), "open, lick"],
            ["opened sneaking, and from the same spot standing", (p, x) => twice(p, x, { sneak: true }, {}), "open, bite"],
        ];
        await Promise.all(lanes.map(async ([name, play, should], i) => {
            const x = 3 + 5 * i, p = stand(`pc_who_${i}`, x, z);
            put("bite", x, z);
            await sleep(5);
            const is = await play(p, x);
            expect(name, is, should);
            dropSim(`pc_who_${i}`);
        }));
        check(`${lanes.length} ways to come up to it`, !wrong.length, wrong);
        // switched off
        wrong.length = 0;
        await clean();
        {
            const p = stand("pc_off", 4, z);
            put("bite", 4, z);
            PC.settings.bite = false;
            await sleep(3);
            expect("switched off", await outcome(p, 4), "open");
            expect("switched off, with a bone", await outcome(p, 4, { item: BONE }), "open");
            await sleep(25);
            PC.settings.bite = true;
            PC.settings.shuffle = false;
            expect("switched on again, and only the other kind off; they haven't moved since they opened it", await outcome(p, 4), "bite");
            PC.settings.shuffle = true;
            // switched off before it snaps: that was no bite, so it owes them nothing
            await sleep(RULES.show + 5);
            at(p, 4, z - 2);
            expect("the tap after that bite", await outcome(p, 4), "open");
            await sleep(25);
            expect("the next one", await outcome(p, 4), "bite");
            PC.settings.bite = false;
            await sleep(RULES.show + 5);
            PC.settings.bite = true;
            at(p, 4, z - 2);
            expect("switched off before it snapped, and on again", await outcome(p, 4), "bite");
            dropSim("pc_off");
        }
        // spectators: the script hears them tap, nothing opens
        {
            const p = stand("pc_ghost", 11, z);
            put("bite", 11, z);
            await sleep(3);
            p.setGameMode(GameMode.Spectator);
            await sleep(3);
            const n = stats.bites, what = await outcome(p, 11);
            info("a spectator taps", what);
            expect("a spectator", [stats.bites > n, PC.eyes.open(block(11, Y, z))], [false, false]);
            // …and in the middle of a bite they disturb nobody: whoever is bitten gets all of it
            for (const [i, how] of [["spectator", {}], ["sneaking, with something in the hand", { sneak: true, item: STICK }]].entries()) {
                const x = 46 + 7 * i, victim = stand(`pc_victim_${i}`, x, z), other = stand(`pc_onlooker_${i}`, x, z);
                put("bite", x, z);
                await sleep(3);
                if (!i) other.setGameMode(GameMode.Spectator);
                await sleep(3);
                chat.on(true);
                const said = chat.list.length, shut = await tap(victim, x, z), others = await tap(other, x, z, how[1]), now = act(x, z);
                await sleep(40);
                expect(`${how[0]}: taps while it bites`, [shut, others, now, chat.list.slice(said).filter((c) => hasKey(c.message, "prankchest.hint.bite")).map((c) => c.player)], [true, false, "bite", [`pc_victim_${i}`]]);
                for (const s of ["victim", "onlooker"]) dropSim(`pc_${s}_${i}`);
            }
            dropSim("pc_ghost");
        }
        // the other chests stay out of it
        for (const [i, kind] of ["worse", "shuffle", "normal"].entries()) {
            const x = 18 + 7 * i, p = stand(`pc_other_${i}`, x, z);
            put(kind, x, z);
            await sleep(3);
            expect(`a ${kind} chest`, await outcome(p, x), "open");
            await sleep(12);
            expect(`a ${kind} chest and a bone`, await outcome(p, x, { item: BONE }), "open");
            dropSim(`pc_other_${i}`);
        }
        check("switched off, for spectators, and with other chests it does nothing", !wrong.length, wrong);
        await clean();
    });

    test("the bite: two players at one chest", async () => {
        await clean();
        const x = 6, z = Z + 12, a = stand("pc_two_a", x, z), b = spawnSim("pc_two_b", x + 1, z - 2, 0);
        put("bite", x, z);
        await sleep(20);
        const before = { ...stats };
        const [first] = await Promise.all([tap(a, x, z), sleep(4)]);
        const second = await tap(b, x, z);
        check("while it bites one, it stays shut for the other, who isn't bitten", first && second && stats.bites === before.bites + 1 && !trick(x, z).mood.lets.has(b.id), { first, second });
        await sleep(30);
        at(b, x + 1, z - 2);
        await sleep(3);
        check("afterwards it is their turn", await tap(b, x, z) === true && stats.bites === before.bites + 2);
        await sleep(30);
        // one of them opens it; for a third one it stays quiet until it is closed
        const c = spawnSim("pc_two_c", x - 1, z - 2, 0);
        at(a, x, z - 2);
        await sleep(12);
        const opened = await tap(a, x, z);
        await sleep(25); // a's view is taken a second after the tap
        const open = PC.eyes.open(block(x, Y, z)), c1 = await tap(c, x, z);
        check("somebody has it open: nobody is bitten", opened === false && open && c1 === false && stats.bites === before.bites + 2, { opened, open, c1 });
        await close(a, c);
        at(c, x - 1, z - 2);
        await sleep(4);
        const closed = !PC.eyes.open(block(x, Y, z)), c2 = await tap(c, x, z);
        check("they have turned away, so it is closed: the next one is bitten", closed && c2 === true && stats.bites === before.bites + 3, { closed, c2, viewers: [...PC.viewers.values()].map((v) => [v.player.name, v.closed]) });
        // sneaking in the middle of a bite opens it, and the picture goes
        forgetAll(b);
        await sleep(30);
        at(b, x + 1, z - 2);
        at(a, x, z - 2);
        await sleep(12);
        const bitten = await tap(b, x, z), mouth = act(x, z), sneak = await tap(a, x, z, { sneak: true });
        await sleep(2);
        check("somebody who sneaks opens it in the middle of a bite, and the picture goes", bitten && mouth === "bite" && sneak === false && act(x, z) === undefined, { bitten, mouth, sneak, now: act(x, z) });
        // a button that stays down
        forgetAll(c);
        await close(a);
        at(c, x - 1, z - 2);
        await sleep(12);
        // a real client says so every few ticks (bot/run_kinds.mjs), a simulated player can't: from here on by hand
        const press = (isFirstEvent) => {
            const ev = { player: c, block: block(x, Y, z), itemStack: undefined, isFirstEvent, cancel: false };
            PC.bite.tapped(ev);
            return ev.cancel;
        };
        const n = stats.bites, held = [await tap(c, x, z)];
        for (let i = 0; i < 9; i++) { // two seconds, longer than the bite
            await sleep(4);
            held.push(press(false));
        }
        check("a button that stays down is one press: one bite, and it stays shut", stats.bites === n + 1 && held.every((h) => h === true), held);
        check("the next press opens it", press(true) === false && press(false) === false && stats.bites === n + 1);
        put("normal", x + 1, z); // now it has another half
        forgetAll(c);
        await sleep(12);
        const slides = (bx, isFirstEvent) => { const ev = { player: c, block: block(bx, Y, z), itemStack: undefined, isFirstEvent, cancel: false }; PC.bite.tapped(ev); return ev.cancel; };
        const long = [slides(x + 1, true)];
        for (let i = 0; i < 9; i++) { // the bite is over long before that
            await sleep(4);
            long.push(slides(x + (i > 6 ? 1 : 0), false));
        }
        check("the other half bites as well, and a press that was bitten there opens neither, however long it lasts", long.every((h) => h === true) && act(x, z) === undefined && stats.bites === n + 2, { long, act: act(x, z), bites: stats.bites - n });
        check("the next press opens it through either half, and when it slides over it is still that press", slides(x, true) === false && slides(x + 1, false) === false && stats.bites === n + 2);
        await sleep(12);
        check("…and that was the one time", slides(x + 1, true) === true);
        await sleep(RULES.show + 12);
        const floor = (isFirstEvent, player = c) => PC.bite.elsewhere({ player, block: block(x, FLOOR_Y, z - 1), isFirstEvent });
        forgetAll(c);
        floor(true);
        const came = [slides(x, false)];
        await sleep(3);
        floor(false); // for a moment, in the middle of the bite
        came.push(slides(x + 1, false));
        const mouthful = act(x, z);
        await sleep(RULES.snap + 3);
        came.push(slides(x, false)); // too late for the same press: nothing has been heard for longer than that
        check("a press that comes from the floor is a tap like any other: it bites, and slipping off for a moment changes nothing", came[0] && came[1] && mouthful === "bite" && !came[2] && stats.bites === n + 4, { came, mouthful, bites: stats.bites - n });
        await sleep(RULES.show + 12);
        forgetAll(c);
        floor(true, { id: c.id, isSneaking: true });
        const safe = [slides(x, false), slides(x + 1, false)];
        await sleep(3);
        check("…unless they sneaked when it began", !safe[0] && !safe[1] && stats.bites === n + 4, { safe, bites: stats.bites - n });
        // they place one: the button is still down, and over it by now
        at(c, x + 4, z - 2);
        await sleep(12);
        c.setItem(new ItemStack(KINDS.bite.item, 1), 0, true);
        await sleep(1);
        c.useItemInSlotOnBlock(0, { x: x + 4, y: FLOOR_Y, z }, Direction.Up, { x: 0.5, y: 1, z: 0.5 });
        await sleep(3);
        const new1 = [slides(x + 4, false), slides(x + 4, false)], kind = trick(x + 4, z)?.kind;
        await sleep(12);
        const then = slides(x + 4, true);
        await sleep(3);
        check("whoever has just placed one isn't bitten for that, but at the next tap", kind === "bite" && !new1[0] && !new1[1] && then === true && stats.bites === n + 5, { kind, new1, then, bites: stats.bites - n });
        for (const s of ["a", "b", "c"]) dropSim(`pc_two_${s}`);
        await clean();
    });

    test("the bite: what counts as closing the chest", async () => {
        await clean();
        const z = Z + 12, floor = (p, x, item) => { p.setItem(new ItemStack(item, 1), 0, true); p.useItemInSlotOnBlock(0, { x, y: FLOOR_Y, z: z - 1 }, Direction.Up, { x: 0.5, y: 1, z: 0.5 }); };
        const turn = (p, by) => { const r = p.getRotation(); p.teleport(p.location, { rotation: { x: r.x, y: r.y + by } }); };
        // somebody it has just bitten has opened it; then a friend comes along. [what the first one does, is it open a second after the tap,
        // is it open after that, is the friend bitten? does their view change?]
        const lanes = [
            ["(nothing: it counts as open)", {}, [true, true, false]],
            ["the head still turns while the window is on its way", { first: (p) => turn(p, 20) }, [true, true, false], true],
            ["they turn a little", { then: (p) => turn(p, 10) }, [true, false, true], true],
            ["one step back", { then: (p) => p.teleport({ ...p.location, z: p.location.z - 1 }) }, [true, false, true]],
            // on a phone or with a controller nothing turns the head between two taps
            ["a bone for it", { then: (p, x) => tap(p, x, z, { item: BONE, still: true }) }, [true, false, true]],
            ["a stick on the floor", { then: (p, x) => floor(p, x, STICK) }, [true, false, true]],
            ["a torch in front of it", { then: (p, x) => floor(p, x, "minecraft:torch") }, [true, false, true]],
            ["sneaking, something in the hand, on the chest", { then: (p, x) => tap(p, x, z, { sneak: true, item: STICK, still: true }) }, [true, false, true]],
        ];
        const is = await Promise.all(lanes.map(async ([, { first, then }], i) => {
            const x = 5 + 12 * i, a = stand(`pc_had_${i}`, x, z), b = spawnSim(`pc_next_${i}`, x + 1, z - 2, 0), open = () => PC.eyes.open(block(x, Y, z)), view = () => json(a.getViewDirection());
            put("bite", x, z);
            await sleep(5);
            await letsIn(a, x, z);
            const looked = view();
            await tap(a, x, z, { still: true });
            await sleep(3);
            first?.(a);
            await sleep(22);
            const before = open();
            await then?.(a, x);
            await sleep(4);
            const after = open(), turned = view() !== looked;
            await sleep(RULES.lick);
            const bitten = await tap(b, x, z);
            for (const s of ["had", "next"]) dropSim(`pc_${s}_${i}`);
            return { is: [before, after, bitten], turned };
        }));
        const wrong = lanes.flatMap(([name, , should, turns = false], i) => (json(is[i]) === json({ is: should, turned: turns }) ? [] : [{ name, ...is[i], should }]));
        check(`${lanes.length} things to do next, and whether a friend is bitten then`, !wrong.length, wrong);
        await clean();
    });

    test("the bite: what has changed by the time it snaps", async () => {
        await clean();
        const z = Z + 12, x = 6, wrong = [], pushed = [], real = Player.prototype.applyKnockback;
        // [what happens between the tap and the snap, is there a "Chomp!", a jolt and a jerk?, a push?]
        const lanes = [
            ["nothing", () => {}, 1, 1],
            ["they are as far away as an arm reaches", (p) => at(p, x, z - 3), 1, 1],
            ["they are four blocks away", (p) => at(p, x, z - 4), 1, 0],
            ["they are ten blocks away", (p) => at(p, x, z - 10), 1, 0],
            ["they stand two blocks higher", (p) => { block(x, Y + 1, z - 2).setType("minecraft:stone"); p.teleport({ x: x + 0.5, y: Y + 2, z: z - 1.5 }); }, 1, 0],
            ["they are in the Nether", (p) => p.teleport({ x: x + 0.5, y: 120, z: z - 1.5 }, { dimension: world.getDimension("nether") }), 0, 0],
            ["it is switched off", () => { PC.settings.bite = false; }, 0, 0],
            ["a P-Chest stands there", () => put("worse", x, z), 0, 0],
            ["broken, and a normal chest stands there", () => { PC.tricks.remove(key(x, Y, z)); put("normal", x, z); }, 0, 0],
            ["no chest stands there", () => cmd(`setblock ${x} ${Y} ${z} air`), 0, 0],
        ];
        Player.prototype.applyKnockback = function (...how) { pushed.push(this.name); return real.apply(this, how); };
        try {
            for (const [i, [name, then, chomp, push]] of lanes.entries()) {
                cmd(`fill 0 ${Y} ${z - 4} 12 ${Y + 2} ${z} air`);
                await sleep(25); // the one before is forgotten
                const p = stand(`pc_snap_${i}`, x, z);
                put("bite", x, z);
                await sleep(5);
                const all = [titles, hurts, shakes, pushed], n = all.map((l) => l.length), bites = stats.bites, shut = await tap(p, x, z), mouth = act(x, z);
                then(p);
                await sleep(RULES.snap + 4);
                const now = act(x, z), got = all.map((l, k) => l.length - n[k]);
                await sleep(RULES.show);
                const is = { shut, bites: stats.bites - bites, mouth, now, got, health: health(p) };
                if (json(is) !== json({ shut: true, bites: 1, mouth: "bite", ...(chomp || name.endsWith("Nether") ? { now: "bite" } : {}), got: [chomp, chomp, chomp, push], health: 20 })) wrong.push({ name, ...is });
                PC.settings.bite = true;
                dropSim(`pc_snap_${i}`);
            }
        } finally {
            Player.prototype.applyKnockback = real;
            PC.settings.bite = true;
        }
        check(`${lanes.length} cases: a word on the screen, a jolt and a jerk only if it snaps while they are there, a push only from near by`, !wrong.length, wrong);
        await clean();
    });

    test("the bite: a bone makes a friend", async () => {
        await clean();
        chat.on(true);
        const x = 6, z = Z + 12, sim = stand("pc_friend", x, z);
        put("bite", x, z);
        put("bite", x + 4, z);
        await sleep(20);
        const start = sim.location, h = hurts.length, c = chat.list.length, before = { ...stats }, t = system.currentTick;
        const words = titles.length + bars.length + shakes.length, shut = await tap(sim, x, z, { item: BONE });
        const face = act(x, z), left = sim.getComponent("minecraft:inventory").container.getItem(0);
        await sleep(RULES.lick + 4);
        check("it licks: no jolt, no push, no word, and the world remembers nothing", shut === true && face === "lick" && stats.licks === before.licks + 1 && stats.bites === before.bites && hurts.length === h && Math.abs(sim.location.z - start.z) < 0.05
            && chat.list.length === c && titles.length + bars.length + shakes.length === words && json(you(sim)) === "{}" && act(x, z) === undefined, { shut, face, you: you(sim), t });
        check("the bone isn't used up", left?.typeId === BONE && left.amount === 1, left?.typeId);
        const second = await tap(sim, x, z, { item: BONE });
        check("with the bone still in the hand it opens", second === false && stats.licks === before.licks + 1, { second });
        const again = [];
        for (let i = 0; i < 3; i++) {
            await close(sim);
            at(sim, x, z - 2);
            again.push(await tap(sim, x, z, { item: BONE }));
        }
        check("…and goes on opening, as long as they come with the bone", json(again) === "[false,false,false]" && stats.licks === before.licks + 1 && stats.bites === before.bites, { again });
        await close(sim);
        at(sim, x + 4, z - 2);
        await sleep(3);
        const other = await tap(sim, x + 4, z, { item: BONE });
        check("another one doesn't know them yet: it licks first", other === true && stats.licks === before.licks + 2 && stats.bites === before.bites, { other });
        await sleep(RULES.lick);
        const guest = spawnSim("pc_no_friend", x + 1, z - 2, 0);
        await sleep(12);
        const theirs = await tap(guest, x, z), mouth = act(x, z);
        check("it is a friend to nobody else: the next one is bitten", theirs === true && mouth === "bite" && stats.bites === before.bites + 1 && stats.licks === before.licks + 2, { theirs, mouth });
        dropSim("pc_no_friend");
        await sleep(RULES.show);
        at(sim, x, z - 2);
        await sleep(3);
        const bare = await tap(sim, x, z);
        check("nor to them once the bone is put away", bare === true && act(x, z) === "bite" && stats.bites === before.bites + 2, { bare, act: act(x, z) });
        // two minutes without them
        await sleep(RULES.show);
        const { lets, licked } = trick(x, z).mood;
        lets.clear();
        licked.set(sim.id, system.currentTick - RULES.friend);
        at(sim, x, z - 2);
        await sleep(3);
        const later = await tap(sim, x, z, { item: BONE });
        check("two minutes later it would like another lick", later === true && stats.licks === before.licks + 3, { later });
        chat.on(false);
        dropSim("pc_friend");
        await clean();
    });

    test("the bite: no jolt for the weak, and nothing at all is lost", async () => {
        await clean();
        const z = Z + 12;
        // [name, before the bite, is there a jolt?]
        const lanes = [
            ["six hearts", (p) => p.getComponent("minecraft:health").setCurrentValue(12), true],
            ["three and a half hearts", (p) => p.getComponent("minecraft:health").setCurrentValue(7), true],
            ["three hearts", (p) => p.getComponent("minecraft:health").setCurrentValue(6), false],
            ["half a heart", (p) => p.getComponent("minecraft:health").setCurrentValue(1), false],
            ["golden hearts", (p) => p.addEffect("minecraft:absorption", 400, { amplifier: 1 }), false],
            ["regeneration", (p) => p.addEffect("minecraft:regeneration", 400, { amplifier: 0 }), true],
            ["creative", (p) => p.setGameMode(GameMode.Creative), false],
            ["resistance", (p) => p.addEffect("minecraft:resistance", 400, { amplifier: 4 }), undefined], // a jolt or not, it doesn't matter
        ];
        cmd("gamerule naturalregeneration false");
        cmd("difficulty hard");
        const is = await Promise.all(lanes.map(async ([name, prepare], i) => {
            const x = 4 + 8 * i, p = stand(`pc_weak_${i}`, x, z);
            put("bite", x, z);
            await sleep(10);
            prepare(p);
            await sleep(5);
            const inv = p.getComponent("minecraft:inventory").container;
            inv.setItem(9, new ItemStack("minecraft:diamond", 7));
            const h = hurts.length, was = health(p), low = [], k0 = shakes.length;
            const shut = await tap(p, x, z), from = p.location.z;
            for (let k = 0; k < 30; k++) {
                if (health(p) < was) low.push(health(p));
                await sleep(1);
            }
            const jolts = hurts.slice(h).filter((e) => e.id === p.id).length, r = { name, shut, jolts, jerks: shakes.slice(k0).filter((s) => s.id === p.id && s.done === 1).length, was, now: health(p), low, pushed: +(from - p.location.z).toFixed(2), things: inv.getItem(9)?.amount };
            dropSim(`pc_weak_${i}`);
            return r;
        }));
        cmd("difficulty normal");
        cmd("gamerule naturalregeneration true");
        const wrong = is.filter((r, i) => r.shut !== true || (lanes[i][2] !== undefined && r.jolts !== Number(lanes[i][2])) || r.jerks !== 1 || r.low.length || r.now < r.was || r.pushed < 0.8 || r.things !== 7);
        check("bitten on Hard: a jolt only for those with more than three hearts and no golden ones, a push and a jerk of the picture for all, no heart is missing", !wrong.length, wrong.length ? wrong : undefined);
        info("the bite on Hard", is.map((r) => `${r.name}: ${r.jolts} jolt, ${r.was} → ${r.now}, ${r.pushed}`));
        await clean();
    });

    test("the bite: where the push ends", async () => {
        await clean();
        cmd("gamerule randomtickspeed 0"); // a field without water would soon be dirt
        const z = Z + 20, top = FLOOR_Y; // the chests stand at z, the players two blocks north of them
        // [what is behind them, how it is built (0 = their own cell, 1 = the one behind …), at least and at most so far back, how they stand; has: what has to be in the second cell behind them, so high above their feet]
        // SLANTING: 2.2 blocks from the middle of the chest, 0.6 to the side for 0.8 back. The way back enters the cells (x+2, z-2) after 0.3 blocks, (x+2, z-3) after 0.93 and (x+3, z-3) after 1.97
        const SLANTING = { x: 1.32, z: 0.24 };
        // FARTHER: the same direction, 2.4 blocks from the middle. The fourth cell on the way back is (x+3, z-4), after 1.98 blocks: a ray that may enter only as many cells as it is long never gets there
        const FARTHER = { x: 1.44, z: 0.08 };
        const fill = (x, from, to, y1, y2, id) => cmd(`fill ${x - 1} ${y1} ${z - 2 - to} ${x + 1} ${y2} ${z - 2 - from} ${id}`);
        const lanes = [
            ["flat ground", () => {}, [1.2, 2.1]],
            ["a wall right behind", (x) => fill(x, 1, 1, Y, Y + 1, "stone"), [0, 0.3]],
            ["a wall two blocks behind", (x) => fill(x, 2, 2, Y, Y + 1, "stone"), [0.6, 1.2]],
            ["a hole right behind", (x) => fill(x, 1, 3, top - 2, top, "air"), [0, 0.3]],
            ["a hole two blocks behind", (x) => fill(x, 2, 4, top - 2, top, "air"), [0.3, 1.3]],
            ["a hole three blocks behind", (x) => fill(x, 3, 5, top - 2, top, "air"), [1.2, 2.1]],
            ["ice behind", (x) => fill(x, 1, 5, top, top, "packed_ice"), [0, 0.3]],
            ["ice under the feet", (x) => fill(x, 0, 0, top, top, "blue_ice"), [0, 0.3]],
            ["slabs", (x) => fill(x, -1, 6, Y, Y, "smooth_stone_slab"), [1.2, 2.1], { y: 0.5 }],
            ["carpets", (x) => fill(x, 0, 6, Y, Y, "red_carpet"), [1.2, 2.1], { y: 0.0625 }],
            ["water two blocks behind", (x) => fill(x, 2, 4, top, top, "water"), [0.3, 1.3]],
            ["lava two blocks behind", (x) => fill(x, 2, 4, top, top, "lava"), [0.3, 1.3]],
            ["an open trapdoor over a shaft", (x) => { fill(x, 1, 2, top - 2, top, "air"); fill(x, 1, 2, top, top, 'trapdoor ["open_bit"=true,"direction"=0,"upside_down_bit"=true]'); }, [0, 0.3]],
            ["a fence behind", (x) => fill(x, 1, 1, Y, Y, "oak_fence"), [0, 0.3]],
            ["standing on the chest", () => {}, [0, 0.3], { y: 1, z: 2 }],
            ["a whole block down", (x) => fill(x, 1, 6, top, top, "air"), [0, 0.3]],
            ["a pressure plate behind", (x) => fill(x, 1, 2, Y, Y, "stone_pressure_plate"), [0, 0.3]],
            ["a field behind", (x) => fill(x, 1, 3, top, top, "farmland"), [0, 0.3]],
            ["a cactus two blocks behind", (x) => { fill(x, 2, 2, top, top, "sand"); cmd(`setblock ${x} ${Y} ${z - 4} cactus`); }, [0, 1.2]],
            ["grass and flowers", (x) => { fill(x, 0, 4, top, top, "grass_block"); fill(x, 0, 3, Y, Y, "short_grass"); }, [1.2, 2.1]],
            ["a tunnel two blocks high", (x) => fill(x, -1, 6, Y + 2, Y + 2, "stone"), [0.8, 2.1]],
            ["a whirlpool two blocks behind", (x) => { fill(x, 2, 4, top - 3, top - 3, "magma"); fill(x, 2, 4, top - 2, top, "water"); }, [0.3, 1.3], { has: [-1, "bubble_column"] }],
            // soul sand below, so the water carries upwards; the open gate keeps it in and lets the player through
            ["a lift two blocks behind", (x) => { fill(x, 1, 3, Y, Y + 2, "stone"); cmd(`fill ${x} ${Y} ${z - 4} ${x} ${Y + 2} ${z - 3} air`); cmd(`fill ${x} ${Y} ${z - 3} ${x} ${Y + 2} ${z - 3} fence_gate ["minecraft:cardinal_direction"="north","open_bit"=true]`);
                cmd(`fill ${x} ${Y} ${z - 4} ${x} ${Y + 2} ${z - 4} water`); system.runTimeout(() => cmd(`setblock ${x} ${top} ${z - 4} soul_sand`), 4); }, [0.3, 1.3], { has: [0, "bubble_column"] }],
            ["seagrass two blocks behind", (x) => { fill(x, 2, 4, top - 1, top - 1, "dirt"); fill(x, 2, 4, top, top, "water"); fill(x, 2, 4, top, top, "seagrass"); }, [0.3, 1.3], { has: [-1, "seagrass"] }],
            ...["magma", "slime", "honey_block", "powder_snow"].map((id) => [`${id} behind`, (x) => fill(x, 1, 3, top, top, id), [0, 0.3], { has: [-1, id] }]),
            ["a fire behind", (x) => { fill(x, 1, 3, top, top, "netherrack"); fill(x, 1, 3, Y, Y, "fire"); }, [0, 0.3], { has: [0, "fire"] }],
            ["sweet berries behind", (x) => { fill(x, 1, 3, top, top, "grass_block"); fill(x, 1, 3, Y, Y, 'sweet_berry_bush ["growth"=3]'); }, [0, 0.3], { has: [0, "sweet_berry_bush"] }],
            ["a cobweb behind", (x) => fill(x, 1, 3, Y, Y, "web"), [0, 0.3], { has: [0, "web"] }],
            // the last ones: they need the room up to x + 3
            ["slanting, flat ground", () => {}, [1.2, 2.1], SLANTING],
            ["slanting, a wall right behind", (x) => cmd(`fill ${x + 2} ${Y} ${z - 3} ${x + 2} ${Y + 1} ${z - 3} stone`), [0, 0.3], SLANTING],
            ["slanting, a wall two blocks behind", (x) => cmd(`fill ${x + 3} ${Y} ${z - 3} ${x + 3} ${Y + 1} ${z - 3} stone`), [0.6, 1.2], SLANTING],
            ["slanting, a hole two blocks behind", (x) => cmd(`fill ${x + 3} ${top - 2} ${z - 4} ${x + 3} ${top} ${z - 3} air`), [0.3, 1.3], SLANTING],
            ["slanting, a wall in the fourth cell on the way", (x) => cmd(`fill ${x + 3} ${Y} ${z - 4} ${x + 3} ${Y + 1} ${z - 4} stone`), [0.6, 1.2], FARTHER],
        ];
        const is = [], ROW = 24; // so many have room side by side
        for (let first = 0; first < lanes.length; first += ROW) {
            cmd(`fill 0 ${Y} ${z - 9} 95 ${Y + 3} ${z + 1} air`);
            cmd(`fill 0 ${top - 3} ${z - 9} 95 ${top} ${z + 1} stone`);
            await sleep(25); // the chests of the row before are forgotten
            is.push(...await Promise.all(lanes.slice(first, first + ROW).map(async (lane, n) => push(lane, 2 + 4 * n))));
        }
        async function push([name, build, , how = {}], x) {
            const who = `pc_push_${x}`, p = spawnSim(who, x, z - 2, 0), from = { x: x + 0.5 + (how.x ?? 0), y: Y + (how.y ?? 0), z: z - 1.5 + (how.z ?? 0) };
            put("bite", x, z);
            await sleep(2);
            build(x);
            p.teleport(from, { rotation: { x: 0, y: 0 } });
            await sleep(18);
            const was = { ...p.location }, there = !how.has || block(x, Y + how.has[0], z - 4)?.typeId === `minecraft:${how.has[1]}`, shut = await tap(p, x, z);
            await sleep(45);
            const now = p.location, r = { name, shut, there, from: +(was.y - Y).toFixed(3), back: +Math.hypot(now.x - was.x, now.z - was.z).toFixed(2), down: +(was.y - now.y).toFixed(2), health: health(p) };
            dropSim(who);
            return r;
        }
        const wrong = is.filter((r, i) => !r.shut || !r.there || r.back < lanes[i][2][0] || r.back > lanes[i][2][1] || r.down > 0.55 || r.health !== 20);
        check(`${lanes.length} places: nobody lands in trouble`, !wrong.length, wrong.length ? wrong : undefined);
        info("the push", is.map((r) => `${r.name}: ${r.back}`));
        cmd("gamerule randomtickspeed 1");
        cmd(`fill 0 ${top - 3} ${z - 9} 95 ${top - 1} ${z + 1} stone`);
        await clean();
    });

    test("the bite: whoever rides, flies, swims or jumps stays where they are", async () => {
        await clean();
        const z = Z + 20, rode = (id) => (p, x) => dim().spawnEntity(id, { x: x + 0.5, y: Y, z: z - 1.5 }).getComponent("minecraft:rideable").addRider(p);
        const pool = (x, deep) => { cmd(`fill ${x - 1} ${Y} ${z - 4} ${x + 1} ${Y + deep} ${z - 1} glass`); cmd(`fill ${x} ${Y} ${z - 3} ${x} ${Y + deep - 1} ${z - 2} water`); };
        // [what they do, how it begins, how to see that they are at it (before the tap; at the snap), are they pushed? what they do right before the snap]
        const lanes = [
            ["standing", () => {}, (p) => p.isOnGround, true],
            ["in a minecart", rode("minecraft:minecart"), (p) => !!p.getComponent("minecraft:riding"), false],
            ["in a boat", rode("minecraft:boat"), (p) => !!p.getComponent("minecraft:riding"), false],
            ["standing in water", (p, x) => pool(x, 1), (p) => p.isInWater && !p.isSwimming, false],
            ["swimming", (p, x) => { pool(x, 2); p.swim(); }, (p) => p.isSwimming, false],
            ["flying", (p) => { p.setGameMode(GameMode.Creative); p.fly(); }, (p) => p.isFlying, false],
            ["in the air", (p) => p.addEffect("minecraft:levitation", 200, { amplifier: 0 }), (p) => !p.isOnGround && !p.isFlying && p.location.y < Y + 1.6, false],
            ["jumping up with fright", () => {}, (p, snap) => p.isOnGround !== snap && p.location.y < Y + 1.3, false, (p) => p.jump()], // so low that there is a floor to land on
        ];
        // a push would hardly move most of them: so what counts is whether there is one
        const pushed = [], real = Player.prototype.applyKnockback;
        Player.prototype.applyKnockback = function (...how) { pushed.push(this.name); return real.apply(this, how); };
        try {
            const is = await Promise.all(lanes.map(async ([name, begin, at, , last], i) => {
                const x = 6 + 9 * i, p = stand(`pc_ride_${i}`, x, z);
                put("bite", x, z);
                await sleep(5);
                begin(p, x);
                await sleep(15);
                const was = { ...p.location }, before = at(p, false), shut = await tap(p, x, z);
                await sleep(RULES.snap - 2);
                last?.(p);
                await sleep(2);
                const still = at(p, true);
                await sleep(20);
                return { name, at: [before, still], shut, pushed: pushed.includes(p.name), moved: +Math.hypot(p.location.x - was.x, p.location.z - was.z).toFixed(2) };
            }));
            const wrong = is.filter((r, i) => !r.shut || !r.at[0] || r.pushed !== lanes[i][3] || (!r.pushed && (!r.at[1] || r.moved > 0.3)));
            check(`${lanes.length} ways to be in front of it: a bite each, and only one push`, !wrong.length, wrong.length ? wrong : is);
        } finally {
            Player.prototype.applyKnockback = real;
        }
        for (const [i] of lanes.entries()) dropSim(`pc_ride_${i}`);
        for (const type of ["minecraft:minecart", "minecraft:boat"]) for (const e of dim().getEntities({ type })) e.remove();
        await clean();
    });

    test("the eye: when it looks out, and from whom it hides", async () => {
        await clean();
        chat.on(true);
        const z = Z + 12;
        /** The next look comes at once if nothing holds it back. */
        const curious = (x) => { const t = trick(x, z); t.mood.shy.next = 0; t.mood.shy.looks = 3; };
        /** Watches the chest at x for so many ticks: what is to be seen there, one after the other. */
        async function watch(x, ticks) {
            const seen = [];
            for (let i = 0; i < ticks; i++) {
                const a = act(x, z) ?? "-";
                if (a !== seen.at(-1)) seen.push(a);
                await sleep(1);
            }
            return seen.join(" ");
        }
        // everybody stands with their back to a chest of their own, all at the same time; other chests are far enough away
        const lanes = [
            ["a back is turned", () => {}, "- peek"],
            ["somebody looks at it", (p, x) => at(p, x, z - 3, 0), "-"],
            ["…and looks past it, at the edge of the view", (p, x) => at(p, x, z - 3, 50), "-"],
            ["a wall in between", (p, x) => cmd(`fill ${x - 3} ${Y} ${z - 1} ${x + 3} ${Y + 3} ${z - 1} stone`), "-"],
            ["something on the lid", (p, x) => block(x, Y + 1, z).setType("minecraft:red_carpet"), "-"],
            ["a spectator", (p) => p.setGameMode(GameMode.Spectator), "-"],
            ["invisible", (p) => p.addEffect("minecraft:invisibility", 2000), "-"],
        ];
        const is = await Promise.all(lanes.map(async ([, prepare], i) => {
            const x = 6 + 13 * i, p = spawnSim(`pc_eye_${i}`, x, z - 3, 180);
            put("bite", x, z);
            await sleep(3);
            prepare(p, x);
            await waitFor(() => trick(x, z)?.mood, 60, 1);
            if (trick(x, z)?.mood) curious(x);
            return await watch(x, 60);
        }));
        const wrong = lanes.flatMap(([name, , should], i) => (is[i] === should ? [] : [{ name, is: is[i], should }]));
        check(`${lanes.length} situations`, !wrong.length, wrong);
        // whoever turns round sees it shut, and a chest a moment later
        const x = 6, p = world.getPlayers({ name: "pc_eye_0" })[0];
        await waitFor(() => act(x, z) === undefined, 200, 2);
        curious(x);
        const out = await waitFor(() => act(x, z) === "peek", 60, 1);
        at(p, x, z - 3, 0);
        const after = await watch(x, 14);
        check("they turn round: it shuts at once and is a chest again", out && /^(peek )?shut -$/.test(after), { out, after });
        // a friend further away sees it behind their back
        at(p, x, z - 3, 180);
        const friend = spawnSim("pc_eye_friend", x, z - 11, 0);
        await sleep(30);
        curious(x);
        check("somebody further away looks at it: it doesn't mind", await waitFor(() => act(x, z) === "peek", 60, 1));
        // tapped while the eye is out
        const opened = await tap(p, x, z, { sneak: true });
        await sleep(1);
        check("opened while it looks out: no picture over an open chest", opened === false && act(x, z) === undefined, { opened, act: act(x, z) });
        lookAway(p);
        await sleep(30);
        curious(x);
        const held = [PC.eyes.open(block(x, Y, z)), await watch(x, 60), PC.eyes.open(block(x, Y, z))];
        check("nor does it look out behind the back of somebody who has it open", json(held) === '[true,"-",true]', held);
        await close(p);
        at(p, x, z - 3, 180);
        await sleep(30);
        curious(x);
        const peeked = await waitFor(() => act(x, z) === "peek", 60, 1), eye = pictureId(x, z);
        at(p, x, z - 2, 0);
        const bitten = await tap(p, x, z);
        check("tapped while it looks out: it bites, with the same picture", peeked && bitten === true && act(x, z) === "bite" && pictureId(x, z) === eye && faces().filter((f) => Math.abs(f.x - x) < 2).length === 1,
            { peeked, bitten, act: act(x, z), eye, now: pictureId(x, z) });
        // switched off while it looks out
        await sleep(30);
        at(p, x, z - 3, 180);
        await sleep(30);
        curious(x);
        const again = await waitFor(() => act(x, z) === "peek", 60, 1);
        PC.settings.bite = false;
        await sleep(10);
        check("switched off while it looks out: it shuts", again && act(x, z) === undefined, { again, act: act(x, z) });
        PC.settings.bite = true;
        const far = {};
        for (const blocks of [7.5, 6.5]) {
            at(p, x, z - blocks, 180);
            await sleep(30);
            curious(x);
            far[blocks] = await watch(x, 60);
        }
        check("it looks out for somebody six and a half blocks away, not for somebody a block further", far[7.5] === "-" && /^(- )?peek$/.test(far[6.5]), far);
        await waitFor(() => !trick(x, z).mood.shy.out && act(x, z) === undefined, 200, 2);
        at(p, x + 4, z - 4, 180);
        await sleep(30);
        curious(x);
        const slanting = await watch(x, 60);
        check("and for somebody who stands at an angle to it", /^(- )?peek$/.test(slanting), slanting);
        chat.on(false);
        lanes.forEach((_, i) => dropSim(`pc_eye_${i}`));
        dropSim("pc_eye_friend");
        await clean();
    });

    test("the eye: whoever is near could see it, from every side", async () => {
        await clean();
        const x = 20, z = Z + 14, sees = (cell) => (head) => PC.eyes.sees({ player: { dimension: dim() }, head }, cell);
        /** Heads all around the chest in this cell, so high over the floor. */
        const around = (cell, heights) => {
            const places = [];
            for (let a = 0; a < 360; a += 7) {
                const [dx, dz] = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)];
                for (const far of [1.3, 2.4, 3.7, 5, 6.6]) for (const up of heights) places.push({ x: cell.x + 0.5 + far * dx, y: Y + up, z: cell.z + 0.5 + far * dz });
            }
            return places;
        };
        put("bite", x, z);
        block(50, Y + 3, z).setType(CHEST);
        await sleep(3);
        const floor = { x, y: Y, z }, places = around(floor, [1.62, 2.62, 4.12]);
        for (const [where, cell, heads] of [["on the floor, from above", floor, places], ["on a shelf, from below and level with it", { x: 50, y: Y + 3, z }, around({ x: 50, z }, [1.62, 2.62, 3.62])]]) {
            const blind = heads.filter((head) => !sees(cell)(head));
            check(`${where}: in the open, from all ${heads.length} places`, !blind.length, { blind: blind.length, some: blind.slice(0, 4) });
            await sleep(1);
            // Why it once was blind from three places out of five: the game's maxDistance is the number of blocks the ray may enter.
            // One more or less than we count is a side that the ray crosses within a hair of an edge.
            const wrong = [], m = { x: cell.x + 0.5, y: cell.y + 0.5, z: cell.z + 0.5 };
            for (const head of heads.filter((_, i) => i % 4 === 0)) {
                const way = { x: m.x - head.x, y: m.y - head.y, z: m.z - head.z }, far = Math.hypot(way.x, way.y, way.z), dir = { x: way.x / far, y: way.y / far, z: way.z / far };
                let least = 1, hit;
                while (least < 40 && !(hit = dim().getBlockFromRay(head, dir, { maxDistance: least, includePassableBlocks: false }))) least++;
                if (hit?.block.typeId !== CHEST || Math.abs(least - blocksEntered(head, m)) > 1) wrong.push({ head, far, least, entered: blocksEntered(head, m), hit: hit?.block.typeId });
            }
            check(`${where}: the game counts the blocks a ray enters`, !wrong.length, { wrong: wrong.length, some: wrong.slice(0, 4) });
            await sleep(1);
        }
        for (const [a, b, c, d] of [[-1, -1, 1, -1], [-1, 1, 1, 1], [-1, 0, -1, 0], [1, 0, 1, 0]]) cmd(`fill ${x + a} ${Y} ${z + b} ${x + c} ${Y + 1} ${z + d} glass`);
        block(x, Y + 1, z).setType("minecraft:glass");
        const through = places.filter(sees(floor));
        check("not through what stands around it", !through.length, { through: through.length, some: through.slice(0, 4) });
        await clean();
    }, { smoke: true });

    // ── the picture ─────────────────────────────────────────────────────────────
    test("the picture: over the right block, in every direction, and gone in time", async () => {
        await clean();
        const z = Z + 4, wrong = [], FACING = { south: 0, west: 1, north: 2, east: 3 };
        const near = (a, b) => Math.abs(a - b) < 0.01;
        const all = () => dim().getEntities({ type: FACE });
        /** Starts a picture at this block, tells where it is, and takes it away again. */
        async function where(x, zz) {
            PC.faces.start(block(x, Y, zz), "peek", 100);
            await sleep(2);
            const f = faces();
            PC.faces.stop(key(x, Y, zz));
            await sleep(1);
            return f.length === 1 ? f[0] : { n: f.length };
        }
        for (const [i, dir] of Object.keys(FACING).entries()) {
            const x = 4 + 6 * i, side = dir === "east" || dir === "west", [dx, dz] = side ? [0, 1] : [1, 0];
            put("bite", x, z, dir);
            const one = await where(x, z);
            if (!(near(one.x, x + 0.5) && near(one.y, Y) && near(one.z, z + 0.5) && one.act === "peek" && one.wide === false && one.facing === FACING[dir])) wrong.push({ dir, one });
            put("normal", x + dx, z + dz, dir);
            for (const [bx, bz] of [[x, z], [x + dx, z + dz]]) {
                const two = await where(bx, bz);
                if (!(near(two.x, x + 0.5 + dx / 2) && near(two.z, z + 0.5 + dz / 2) && two.wide === true && two.facing === FACING[dir])) wrong.push({ dir, two });
            }
        }
        check("on a single chest over it, on a double one between its halves, whichever was asked", !wrong.length, wrong);
        // four in a row: two double chests, with the same things in them they look alike
        wrong.length = 0;
        for (const things of [[], [[3, "minecraft:stone", 2]]]) {
            cmd(`fill 40 ${Y} ${z} 43 ${Y} ${z} air`);
            for (const x of [40, 41, 42, 43]) put(x % 2 ? "normal" : "bite", x, z);
            for (const x of [40, 42]) for (const [s, id, n] of things) container(x, Y, z).setItem(s, new ItemStack(id, n));
            for (const x of [40, 41, 42, 43]) {
                const f = await where(x, z);
                if (!near(f.x, x < 42 ? 41 : 43)) wrong.push([things.length, x, f]);
            }
            for (const x of [40, 42]) if (54 - container(x, Y, z).emptySlotsCount !== things.length) wrong.push([things.length, x, "something stayed in it"]);
        }
        check("two double chests side by side: always over the right two", !wrong.length, wrong);
        // the chest goes, by whatever means: so does the picture, or nobody could build there
        wrong.length = 0;
        const ways = {
            "/setblock": (x) => cmd(`setblock ${x} ${Y} ${z + 8} air`),
            "an explosion": (x) => dim().createExplosion({ x: x + 0.5, y: Y + 0.5, z: z + 9.5 }, 3, { breaksBlocks: true }),
            "a piston": (x) => { block(x, Y, z + 9).setPermutation(BlockPermutation.resolve("minecraft:piston", { facing_direction: 3 })); block(x, FLOOR_Y, z + 9).setType("minecraft:redstone_block"); },
        };
        for (const [i, [way, go]] of Object.entries(ways).entries()) {
            const x = 6 + 14 * i;
            put("bite", x, z + 8);
            PC.faces.start(block(x, Y, z + 8), "peek", 200);
            await sleep(3);
            const was = all().length;
            go(x);
            const gone = await waitFor(() => !all().length, 12, 1);
            if (was !== 1 || !gone) wrong.push({ way, was, now: all().length });
            for (const f of all()) f.remove();
            PC.faces.stop(key(x, Y, z + 8));
        }
        check("the chest is gone: the picture goes within half a second", !wrong.length, wrong);
        cmd(`fill 0 ${FLOOR_Y} ${Z} 95 ${FLOOR_Y} ${Z + 31} stone`);
        // never many
        const row = Array.from({ length: 10 }, (_, i) => 3 + 3 * i);
        for (const x of row) put("bite", x, z + 14);
        const asked = row.map((x) => !!PC.faces.start(block(x, Y, z + 14), "peek", 60));
        await sleep(2);
        const eyes = all().length;
        const must = !!PC.faces.start(block(row[9], Y, z + 14), "bite", 60, true);
        await sleep(2);
        const now = faces();
        check("eight at a time; a bite sends an eye home", asked.filter(Boolean).length === 8 && eyes === 8 && must && now.length === 8 && now.filter((f) => f.act === "bite").length === 1, { asked, eyes, now: now.map((f) => f.act) });
        // the same picture goes on when something else happens
        const id = () => all().find((e) => Math.abs(e.location.x - row[9] - 0.5) < 0.5)?.id, before = id();
        PC.faces.start(block(row[9], Y, z + 14), "lick", 60, true);
        await sleep(2);
        check("from one act to the next it is the same picture", before !== undefined && id() === before && act(row[9], z + 14) === "lick", [before, id(), act(row[9], z + 14)]);
        cmd("kill @e[type=prankchest:face]");
        await sleep(25); // for a second it is dying
        PC.faces.start(block(row[9], Y, z + 14), "bite", 20, true);
        await sleep(2);
        check("killed by a command: the next one comes all the same", act(row[9], z + 14) === "bite", faces());
        await sleep(70);
        check("in the end none is left", all().length === 0, faces());
        await clean();
    }, { smoke: true });

    test("the picture: somebody places a chest beside it, and the two are one from now on", async () => {
        await clean();
        const z = Z + 12, wrong = [];
        for (const [i, kind] of ["bite", "shuffle"].entries()) {
            const x = 10 + 20 * i, sim = spawnSim(`pc_builder_${i}`, x + 1, z - 2, 0);
            put(kind, x, z);
            sim.setItem(new ItemStack(CHEST, 2), 0, true);
            await sleep(3);
            PC.faces.start(block(x, Y, z), "peek", 200);
            await sleep(3);
            const was = faces();
            await useOnFloor(sim, 0, x + 1, z);
            const size = container(x, Y, z).size, left = faces();
            PC.faces.start(block(x, Y, z), "peek", 60);
            await sleep(2);
            const now = faces();
            if (was.length !== 1 || was[0].wide !== false || size !== 54 || left.length || now.length !== 1 || now[0].wide !== true) wrong.push({ kind, was, size, left, now });
            PC.faces.stop(key(x, Y, z));
            dropSim(`pc_builder_${i}`);
            await sleep(2);
        }
        check("the picture for a single chest goes, the next one is as wide as both", !wrong.length, wrong);
        await clean();
    });

    test("the picture: goes away by itself if nobody takes it away", async () => {
        // the script that made it may be gone: /reload, another add-on, an error
        const e = dim().spawnEntity(FACE, { x: 80.5, y: Y, z: Z + 28.5 }), t = system.currentTick;
        await sleep(10);
        const there = e.isValid, hit = e.applyDamage(5);
        await waitFor(() => !e.isValid, 440, 10);
        check("after 20 seconds, and nobody can hit it", there && !hit && !e.isValid && system.currentTick - t >= 380, { there, hit, ticks: system.currentTick - t });
    }, { smoke: true });

    // ── the shuffle ─────────────────────────────────────────────────────────────
    /** The 27 slots of this block as text, "" = empty. In a double chest `second` = it was placed second. */
    const slots = (x, z, second = false) => {
        const c = container(x, Y, z);
        return Array.from({ length: 27 }, (_, i) => c.getItem((second ? 27 : 0) + i)).map((it) => (it ? `${it.typeId.slice(10)}*${it.amount}` : ""));
    };
    const taken = (list) => list.flatMap((s, i) => (s ? [i] : [])).join();
    const cells = (n) => { const q = picture(n); return [...q.eyes, ...q.rest].sort((a, b) => a - b).join(); };
    const same = (a, b) => json([...a].sort()) === json([...b].sort());
    /** Puts these things into the first slots of the block: [name, amount], … */
    const lay = (x, z, things, second = false) => things.forEach(([id, n], i) => container(x, Y, z).setItem((second ? 27 : 0) + i, new ItemStack(`minecraft:${id}`, n)));
    const NINE = [["diamond", 1], ["diamond", 2], ["bread", 3], ["torch", 9], ["oak_log", 5], ["iron_ingot", 6], ["stone", 7], ["coal", 8]];

    test("the shuffle: a smile behind their back", async () => {
        await clean();
        chat.on(true);
        const x = 6, z = Z + 12, sim = stand("pc_shuffled", x, z);
        put("shuffle", x, z);
        lay(x, z, NINE);
        await sleep(20);
        const before = { ...stats }, c = chat.list.length;
        const shut = await tap(sim, x, z);
        await sleep(4);
        container(x, Y, z).setItem(8, new ItemStack("minecraft:apple", 4)); // the ninth stack
        const left = slots(x, z);
        lookAway(sim);
        await sleep(RULES.unseenToShuffle + 40);
        check("not while they stand there with the window open, wherever they look", shut === false && PC.eyes.open(block(x, Y, z)) && json(slots(x, z)) === json(left), slots(x, z));
        await close(sim);
        const t = system.currentTick, moved = await waitFor(() => json(slots(x, z)) !== json(left), 80, 1), took = system.currentTick - t, now = slots(x, z);
        await sleep(2);
        check("they have closed it and look away: the same things, elsewhere, all at once", moved && took >= RULES.unseenToShuffle - 6 && took <= RULES.unseenToShuffle + 6 && same(now, left), { took, now });
        check("two eyes and a mouth, the eyes are the two diamonds", taken(now) === cells(9) && [now[2], now[6]].every((s) => s.startsWith("diamond*")), taken(now));
        check("it rattles", act(x, z) === "chew" && stats.shuffles === before.shuffles + 1, act(x, z));
        at(sim, x, z - 2, 0);
        await sleep(5);
        check("they turn round: a chest like any other", act(x, z) === undefined, act(x, z));
        check("nothing is said yet", !chat.list.slice(c).some((m) => m.player === "pc_shuffled"));
        await tap(sim, x, z);
        await closeAndRead(sim);
        const said = chat.list.slice(c).filter((m) => m.player === "pc_shuffled");
        check("they have seen it: one line that explains it", said.length === 1 && hasKey(said[0].message, "prankchest.hint.shuffle") && json(you(sim)) === '{"v":1,"told":["shuffle"]}', { said, you: you(sim) });
        await sleep(50);
        check("they have changed nothing: it leaves the things alone", json(slots(x, z)) === json(now) && stats.shuffles === before.shuffles + 1, slots(x, z));
        // and again
        at(sim, x, z - 2, 0);
        await sleep(3);
        await tap(sim, x, z);
        container(x, Y, z).setItem(0, new ItemStack("minecraft:stick", 1));
        await close(sim);
        const more = await waitFor(() => taken(slots(x, z)) === cells(10), 80, 1);
        await sleep(5);
        check("one thing more: another picture, not another word", more && chat.list.slice(c).filter((m) => m.player === "pc_shuffled").length === 1, taken(slots(x, z)));
        chat.on(false);
        dropSim("pc_shuffled");
        await clean();
    });

    test("the shuffle: when it keeps its hands off", async () => {
        await clean();
        const z = Z + 12, HOPPER = "minecraft:hopper";
        /** They open it, put something in and close it again; at the end they stand with their side to it. */
        const visit = async (p, x, how) => { await tap(p, x, z, how); container(x, Y, z).setItem(20, new ItemStack("minecraft:apple", 1)); await close(p); };
        /** One thing more, or some of a stack, or whatever. */
        const change = async (p, x, how, slot, id, n) => { await tap(p, x, z, how); container(x, Y, z).setItem(slot, new ItemStack(`minecraft:${id}`, n)); await close(p); };
        // [name, what happens, is it shuffled? does something take things out?]; everybody has a chest of their own
        const lanes = [
            ["(as ever)", visit, true],
            ["some of a stack taken out", (p, x) => change(p, x, {}, 3, "torch", 4), true],
            ["something added to a stack", (p, x) => change(p, x, {}, 3, "torch", 12), true],
            ["nothing was changed", async (p, x) => { await tap(p, x, z); await close(p); }, false],
            ["only looked at, never opened", async (p, x) => { container(x, Y, z).setItem(20, new ItemStack("minecraft:apple", 1)); at(p, x, z - 2, 180); }, false],
            ["they sneak", (p, x) => visit(p, x, { sneak: true }), false],
            ["they sneak, close it and open it standing", async (p, x) => { await tap(p, x, z, { sneak: true }); await sleep(RULES.held); await visit(p, x); }, true],
            ["they sneak the second time", async (p, x) => { await visit(p, x); at(p, x, z - 2); await tap(p, x, z, { sneak: true }); await close(p); }, false],
            ["a hopper beside it", async (p, x) => { block(x + 1, Y, z).setType(HOPPER); await visit(p, x); }, false],
            ["a hopper under it", async (p, x) => { block(x, FLOOR_Y, z).setType(HOPPER); block(x, FLOOR_Y, z).setPermutation(BlockPermutation.resolve(HOPPER, { toggle_bit: true })); await visit(p, x); }, false, true],
            ["its other half lies to the south, and is the one that is opened", async (p, x) => {
                put("shuffle", x, z, "east");
                put("normal", x, z + 1, "east");
                lay(x, z, NINE);
                await tap(p, x, z + 1, { face: Direction.East });
                container(x, Y, z).setItem(20, new ItemStack("minecraft:apple", 1));
                await close(p);
            }, true],
            ["they look at it again", async (p, x) => { await visit(p, x); at(p, x, z - 2, 0); }, false],
            ["changed, and changed back the next time", async (p, x) => { await visit(p, x); at(p, x, z - 2); await tap(p, x, z); container(x, Y, z).setItem(20, undefined); await close(p); }, false],
            ["changed, and only opened the next time", async (p, x) => { await visit(p, x); at(p, x, z - 2); await tap(p, x, z); await close(p); }, true],
            // the last one, and twice as far away: the friend has the chests beside it before their eyes as well
            ["somebody ten blocks away looks at it", async (p, x) => { spawnSim("pc_off_friend", x, z - 11, 0); await visit(p, x); }, false],
        ];
        const wrong = [], ROW = 9;
        for (let from = 0; from < lanes.length; from += ROW) {
            await Promise.all(lanes.slice(from, from + ROW).map(async (lane, i) => {
                const [name, play, should, drains] = lane, x = 4 + 8 * (lane === lanes.at(-1) ? i + 1 : i), p = stand(`pc_off_${i}`, x, z);
                put("shuffle", x, z);
                lay(x, z, NINE);
                await sleep(5);
                await play(p, x);
                const left = slots(x, z);
                await sleep(60);
                const now = slots(x, z), r = { shuffled: !!trick(x, z).mess, ...(drains ? {} : { moved: json(now) !== json(left), nothingLost: same(now, left) }) };
                if (json(r) !== json({ shuffled: should, ...(drains ? {} : { moved: should, nothingLost: true }) })) wrong.push({ name, ...r, should });
            }));
            await clean();
        }
        check(`${lanes.length} situations`, !wrong.length, wrong);
        // switched off; opened by somebody else; the wrong chest opened
        const x = 6, p = stand("pc_off_p", x, z), q = spawnSim("pc_off_q", x + 1, z - 2, 0);
        put("shuffle", x, z);
        lay(x, z, NINE);
        PC.settings.shuffle = false;
        await sleep(5);
        await visit(p, x);
        const left = slots(x, z);
        await sleep(50);
        check("switched off: it keeps still", json(slots(x, z)) === json(left), slots(x, z));
        PC.settings.shuffle = true;
        PC.settings.bite = false;
        at(p, x, z - 2);
        await sleep(3);
        await tap(p, x, z);
        await sleep(20);
        await tap(q, x, z);
        lookAway(q);
        container(x, Y, z).setItem(21, new ItemStack("minecraft:cake", 1));
        const two = slots(x, z);
        p.teleport(p.location, { rotation: { x: 0, y: 180 } });
        await sleep(RULES.unseenToShuffle + 40);
        check("one has closed it, the other one still has it open: it waits", json(slots(x, z)) === json(two) && PC.eyes.open(block(x, Y, z)), slots(x, z));
        await close(q);
        check("both have closed it: now", await waitFor(() => json(slots(x, z)) !== json(two), 60, 1) && same(slots(x, z), two), slots(x, z));
        PC.settings.bite = true;
        put("normal", x, z - 1, "south"); // beside it, but not its other half
        await sleep(40);
        at(p, x + 0.2, z - 2.5);
        await sleep(3);
        const mine = slots(x, z), told = () => chat.list.slice(said).filter((c) => hasKey(c.message, "prankchest.hint.shuffle")).map((c) => c.player);
        for (const s of [p, q]) forgetAll(s);
        chat.on(true);
        const said = chat.list.length;
        await tap(p, x, z - 1, { face: Direction.North });
        container(x, Y, z - 1).setItem(0, new ItemStack("minecraft:cake", 1));
        await close(p, q);
        await sleep(50);
        check("something was put into a chest beside it: that's none of its business", json(slots(x, z)) === json(mine) && slots(x, z - 1)[0] === "cake*1", slots(x, z - 1));
        check("…and whoever opened only that one isn't told what the other one likes to do", json(told()) === "[]" && trick(x, z).mess, told());
        cmd(`setblock ${x} ${Y} ${z - 1} air`);
        trick(x, z).mood = undefined; // as after a restart
        at(p, x, z - 2);
        await sleep(3);
        await tap(p, x, z);
        await closeAndRead(p);
        check("…until they open it, also if the world was closed in between", json(told()) === '["pc_off_p"]', told());
        // it has shuffled once, and is switched off since: that would be a lie
        const later = told().length;
        PC.settings.shuffle = false;
        for (const on of [false, true]) {
            PC.settings.shuffle = on;
            at(q, x + 1, z - 2);
            await sleep(12);
            await tap(q, x, z);
            await closeAndRead(q);
            check(on ? "…switched on again: they read it the next time" : "…while it is switched off nobody is told that it shuffles", told().length === later + (on ? 1 : 0) && trick(x, z).mess, told());
        }
        forgetAll(q);
        // with a phone or a controller: the next chest from the same spot, and nobody has turned their head yet
        put("normal", x + 2, z);
        at(q, x + 1, z - 2);
        await sleep(12);
        const looked = [await tap(q, x, z)];
        await sleep(25);
        const quiet = told().length;
        looked.push(await tap(q, x + 2, z, { still: true }));
        await sleep(25);
        const between = told().length;
        await closeAndRead(q);
        check("…or the chest beside it first: they read it once they have closed that one too", json(looked) === "[false,false]" && quiet === 2 && between === 2 && json(told()) === '["pc_off_p","pc_off_q","pc_off_q"]', { looked, quiet, between, told: told() });
        cmd(`setblock ${x + 2} ${Y} ${z} air`);
        // somebody else at a chest beside it that isn't its other half
        put("normal", x + 1, z, "east");
        for (const [how, one, two, should] of [["they sneak, the other one doesn't: it stays as they left it", true, false, false], ["the other one sneaks, they don't: it shuffles", false, true, true]]) {
            at(p, x, z - 2);
            at(q, x + 1, z - 2);
            await sleep(12);
            await tap(p, x, z, { sneak: one });
            await tap(q, x + 1, z, { sneak: two });
            const c = container(x, Y, z), free = Array.from({ length: 27 }, (_, i) => i).find((i) => !c.getItem(i));
            c.setItem(free, new ItemStack("minecraft:bread", 3));
            const as = slots(x, z);
            await close(p, q);
            await sleep(50);
            check(`two at neighbouring chests: ${how}`, (json(slots(x, z)) !== json(as)) === should && same(slots(x, z), as), { as, is: slots(x, z) });
        }
        // the only one there is, gone while they have it open
        forgetAll(p);
        cmd(`setblock ${x + 1} ${Y} ${z} air`);
        at(p, x, z - 2);
        await sleep(12);
        const last = PC.tricks.all.size === 1 && trick(x, z).mess, before = told().length;
        await tap(p, x, z);
        await sleep(4);
        cmd(`setblock ${x} ${Y} ${z} air`);
        await waitFor(() => !PC.tricks.all.size, 40, 1);
        const unsaid = told().length === before;
        await closeAndRead(p);
        check("the last one in the world is broken before they turn away: they still read what it was", last && unsaid && !PC.tricks.all.size && told().length === before + 1, { last, unsaid, left: PC.tricks.all.size, told: told().slice(before) });
        chat.on(false);
        for (const s of ["p", "q"]) dropSim(`pc_off_${s}`);
        await clean();
    });

    test("the shuffle: in a double chest only its own half", async () => {
        await clean();
        const z = Z + 12, TOP = NINE.slice(0, 5), LOW = [["apple", 2], ["string", 3], ["bone", 4], ["flint", 5]];
        // [the one placed first, the one placed second, which of them is tapped]
        const pairs = [["shuffle", "normal", 0], ["shuffle", "normal", 1], ["normal", "shuffle", 0], ["normal", "shuffle", 1], ["shuffle", "bite", 0], ["bite", "shuffle", 1], ["shuffle", "shuffle", 0], ["shuffle", "shuffle", 1], ["normal", "normal", 0]];
        const wrong = [];
        await Promise.all(pairs.map(async ([a, b, which], i) => {
            const x = 4 + 10 * i, p = spawnSim(`pc_half_${i}`, x + which, z - 2, 0);
            put(a, x, z);
            put(b, x + 1, z);
            lay(x, z, TOP);
            lay(x, z, LOW, true);
            await sleep(5);
            for (const [h, kind] of [a, b].entries()) if (kind === "bite") await letsIn(p, x + h, z); // one lid, one mouth
            await tap(p, x + which, z);
            container(x, Y, z).setItem(10, new ItemStack("minecraft:cake", 1)); // something new in each half
            container(x, Y, z).setItem(37, new ItemStack("minecraft:cake", 1));
            const left = [slots(x, z), slots(x, z, true)], should = [a, b].map((kind, h) => (kind === "shuffle" ? cells([6, 5][h]) : taken(left[h])));
            await close(p);
            // one after the other: the second half waits until the first has done rattling, and until no eye looks out of the biting half
            const when = [];
            await waitFor(() => [0, 1].filter((h) => (when[h] ??= taken(slots(x, z, !!h)) === should[h] ? system.currentTick : undefined)).length === 2, 400, 1);
            if (a === b && a === "shuffle" && !(Math.abs(when[0] - when[1]) >= RULES.chew - 2)) wrong.push({ pair: [a, b, which], what: "both at once", when });
            await sleep(30);
            const now = [slots(x, z), slots(x, z, true)];
            for (const [h, kind] of [a, b].entries()) {
                if (!same(now[h], left[h]) || taken(now[h]) !== should[h] || (kind !== "shuffle" && json(now[h]) !== json(left[h]))) wrong.push({ pair: [a, b, which], half: h, now: now[h], left: left[h] });
            }
            dropSim(`pc_half_${i}`);
        }));
        check(`${pairs.length} double chests, tapped on either half: each half shuffles itself or lies still`, !wrong.length, wrong);
        await clean();
    });

    test("the shuffle: beside a P-Chest every timer goes on", async () => {
        await clean();
        const z = Z + 12, wrong = [];
        for (const [i, order] of [["worse", "shuffle"], ["shuffle", "worse"]].entries()) {
            const x = 6 + 12 * i, s = order[0] === "shuffle" ? 0 : 27;
            put(order[0], x, z);
            put(order[1], x + 1, z);
            const p = stand(`pc_timer_${i}`, x, z), c = container(x, Y, z);
            await sleep(5);
            c.setItem(s + 4, new ItemStack("minecraft:gold_ingot", 3));
            const t = system.currentTick, find = (id) => Array.from({ length: 54 }, (_, k) => k).find((k) => c.getItem(k)?.typeId === `minecraft:${id}`);
            await sleep(3);
            await tap(p, x, z);
            c.setItem(s + 5, new ItemStack("minecraft:stick", 1));
            await close(p); // about 30 ticks
            const from = find("gold_ingot"), shuffled = await waitFor(() => find("gold_ingot") !== from, 60, 1), at1 = system.currentTick - t;
            await waitFor(() => find("iron_ingot") !== undefined, 120, 1);
            const took = system.currentTick - t, where = find("iron_ingot");
            await sleep(PC.settings.delay + 45);
            const r = { order, shuffled: at1, worse: took, where, own: where >= s && where < s + 27, later: find("iron_ingot") === where, stick: find("stick") };
            if (!shuffled || at1 >= PC.settings.delay || took < PC.settings.delay - 1 || took > PC.settings.delay + 25 || !r.own || !r.later) wrong.push(r);
            info("a P-Chest and a P-Shuffler", r);
            dropSim(`pc_timer_${i}`);
        }
        check("the gold is shuffled, gets worse when its time has come, and only once", !wrong.length, wrong);
        await clean();
    });

    test("the shuffle: 300 times, with awkward things", async () => {
        await clean();
        const x = 6, z = Z + 12;
        // a shulker box with things in it, the way the game makes one: broken
        block(x, Y + 3, z).setType("minecraft:red_shulker_box");
        const inner = container(x, Y + 3, z);
        inner.setItem(0, new ItemStack("minecraft:diamond", 5));
        inner.setItem(26, new ItemStack("minecraft:netherite_ingot", 2));
        cmd(`setblock ${x} ${Y + 3} ${z} air destroy`);
        await sleep(4);
        const drop = dim().getEntities({ type: "minecraft:item", location: { x, y: Y + 1, z }, maxDistance: 8 }).find((e) => e.getComponent("minecraft:item").itemStack.typeId === "minecraft:red_shulker_box");
        const shulker = drop?.getComponent("minecraft:item").itemStack;
        drop?.remove();
        check("(a full shulker box)", !!shulker);
        const make = (id, n = 1, f) => { const it = new ItemStack(id, n); f?.(it); return it; };
        const awkward = [
            make("minecraft:diamond_sword", 1, (it) => { it.nameTag = "Exc §aalibur"; it.setLore(["one", "two"]); it.getComponent("minecraft:durability").damage = 100; it.keepOnDeath = true; it.setDynamicProperty("test:n", 7);
                it.getComponent("minecraft:enchantable").addEnchantment({ type: new EnchantmentType("sharpness"), level: 3 }); }),
            make("minecraft:cobblestone", 64), make("minecraft:cobblestone", 13), make("minecraft:ender_pearl", 16), make("minecraft:writable_book"), make("minecraft:milk_bucket"), make("minecraft:filled_map"),
            make("minecraft:stick", 5, (it) => { it.lockMode = ItemLockMode.inventory; }), make(KINDS.bite.item, 3), make(KINDS.shuffle.item, 64), ...(shulker ? [shulker] : []),
        ];
        const print = (it) => {
            const wear = it.getComponent("minecraft:durability"), magic = it.getComponent("minecraft:enchantable");
            return [it.typeId, it.amount, it.nameTag, it.getLore(), wear?.damage, it.keepOnDeath, it.lockMode, it.getDynamicPropertyIds().map((id) => [id, it.getDynamicProperty(id)]), magic?.getEnchantments().map((e) => [e.type.id, e.level])].map((v) => json(v) ?? "").join(" ");
        };
        put("shuffle", x, z);
        put("shuffle", x + 2, z);
        put("normal", x + 3, z);
        put("normal", x + 5, z);
        put("shuffle", x + 6, z);
        await sleep(3);
        const wrong = [];
        let done = 0;
        for (let round = 0; round < 300; round++) {
            const [bx, from] = [[x, 0], [x + 2, 0], [x + 6, 27]][round % 3], tr = trick(bx, z), c = container(bx, Y, z), n = 1 + (round % 27);
            if (round < 81 || round % 10 === 0) { // laid anew, at random; else what the last round has left
                for (let i = 0; i < c.size; i++) c.setItem(i, undefined);
                const free = Array.from({ length: 27 }, (_, i) => i);
                for (let i = 0; i < n; i++) c.setItem(from + free.splice(Math.floor(Math.random() * free.length), 1)[0], awkward[i % awkward.length]);
                if (c.size > 27) c.setItem(27 - from + 7, awkward[0]); // in the half that isn't its own
            }
            const read = () => Array.from({ length: c.size }, (_, i) => c.getItem(i)).map((it) => (it ? print(it) : ""));
            const was = read(), touch = round % 5 === 4;
            // nobody is near: closed, and nobody has looked for long enough
            tr.mood = { armed: { was: "", touch } };
            const now = system.currentTick;
            PC.shuffle.look(tr, now, true);
            const did = PC.shuffle.look(tr, now + RULES.unseenToShuffle, true), is = read();
            const own = is.slice(from, from + 27), before = was.slice(from, from + 27), full = before.filter(Boolean).length;
            if (did) done++;
            if (!same(own, before)) wrong.push({ round, what: "not the same things", gone: before.filter((s) => !own.includes(s)), came: own.filter((s) => !before.includes(s)) });
            if (json([...is.slice(0, from), ...is.slice(from + 27)]) !== json([...was.slice(0, from), ...was.slice(from + 27)])) wrong.push({ round, what: "the other half has changed" });
            if (!touch && picture(full) && taken(own) !== cells(full)) wrong.push({ round, what: "not the picture", full, taken: taken(own) });
            // one stack alone lies somewhere in the first row, several in every second slot from the first on
            if (touch && full <= 13 && (full === 1 ? ![0, 2, 4, 6, 8].includes(Number(taken(own))) : taken(own) !== Array.from({ length: full }, (_, i) => 2 * i).join())) wrong.push({ round, what: "not every second slot", full, taken: taken(own) });
            if (json(own) === json(before)) wrong.push({ round, what: "nothing has changed", full, taken: taken(own) });
            if (round % 40 === 39) await sleep(1);
        }
        check("the same things to the last mark, in its own slots, as the picture wants it", !wrong.length && done > 250, { done, wrong: wrong.slice(0, 5), n: wrong.length });
        if (shulker) { // what is in the box is seen when it stands somewhere: a dispenser puts it down
            const c = container(x, Y, z);
            for (let i = 0; i < 27; i++) c.setItem(i, undefined);
            c.setItem(3, shulker);
            for (let i = 0; i < 20; i++) {
                trick(x, z).mood = { armed: { was: "", touch: false } };
                PC.shuffle.look(trick(x, z), system.currentTick, true);
                PC.shuffle.look(trick(x, z), system.currentTick + RULES.unseenToShuffle, true);
            }
            const slot = Number(taken(slots(x, z)));
            block(x, Y, z + 4).setPermutation(BlockPermutation.resolve("minecraft:dispenser", { facing_direction: 1 }));
            container(x, Y, z + 4).setItem(0, c.getItem(slot));
            block(x + 1, Y, z + 4).setType("minecraft:redstone_block");
            await sleep(20);
            const box = container(x, Y + 1, z + 4), things = box ? Array.from({ length: box.size }, (_, i) => box.getItem(i)).flatMap((it, i) => (it ? [[i, it.typeId, it.amount]] : [])) : undefined;
            check("what was in the shulker box still is", json(things) === '[[0,"minecraft:diamond",5],[26,"minecraft:netherite_ingot",2]]', { slot, things });
        }
        await clean();
    }, { smoke: true });

    test("the shuffle: many at once take turns", async () => {
        await clean();
        const z = Z + 12, n = 12, xs = Array.from({ length: n }, (_, i) => 4 + 2 * i), when = new Map();
        for (const x of xs) { put("shuffle", x, z); lay(x, z, NINE); }
        const p = spawnSim("pc_many", 15, z - 5, 180); // among them, with their back to them
        await sleep(25);
        const left = slots(xs[0], z);
        for (const x of xs) trick(x, z).mood = { armed: { was: "", touch: false } };
        const t = system.currentTick;
        let rattling = 0;
        for (let i = 0; i < 90 && when.size < n; i++) {
            for (const x of xs) if (!when.has(x) && json(slots(x, z)) !== json(left)) when.set(x, system.currentTick - t);
            rattling = Math.max(rattling, faces().length);
            await sleep(1);
        }
        const one = 30; // a single stack, for somebody with a phone: from the first slot, where a quick move puts it, to another one in sight
        put("shuffle", one, z);
        lay(one, z, [["bread", 5]]);
        trick(one, z).mood = { armed: { was: "", touch: true } };
        await waitFor(() => !slots(one, z)[0], 80, 1);
        check("a single stack for a phone: somewhere else in the first row", [2, 4, 6, 8].some((s) => slots(one, z)[s] === "bread*5"), slots(one, z));
        const ticks = [...when.values()].sort((a, b) => a - b), most = Math.max(...ticks.map((v) => ticks.filter((w) => w === v).length));
        check("never two in one tick, and all of them within three seconds; eight rattle at a time, never more", ticks.length === n && most === 1 && ticks[n - 1] < 90 && rattling === 8, { ticks, rattling });
        dropSim("pc_many");
        await clean();
    });

    test("the shuffle: whoever dies with the window open has closed it", async () => {
        await clean();
        const x = 6, z = Z + 12, sim = stand("pc_dies", x, z);
        put("shuffle", x, z);
        lay(x, z, NINE);
        await sleep(20);
        await tap(sim, x, z);
        container(x, Y, z).setItem(20, new ItemStack("minecraft:cake", 1));
        await sleep(60);
        const open = PC.eyes.open(block(x, Y, z)), left = slots(x, z);
        sim.kill();
        await sleep(4);
        const now = PC.eyes.open(block(x, Y, z));
        check("open for three seconds, closed at once", open === true && now === false, { open, now });
        sim.respawn(); // until then they still see the chest, behind the words on their screen
        await sleep(2);
        at(sim, 90, Z + 28, 180);
        check("…and when they are back to life somewhere else, it shuffles", await waitFor(() => json(slots(x, z)) !== json(left), 80, 1) && same(slots(x, z), left));
        dropSim("pc_dies");
        await clean();
    });

    test("the picture: hoppers don't mind it", async () => {
        await clean();
        const z = Z + 12, all = (x, y) => { const c = container(x, y, z); let n = 0; for (let i = 0; i < c.size; i++) n += c.getItem(i)?.amount ?? 0; return n; };
        // [x, the hopper is over the chest, there is a picture]
        const lanes = [[6, true, true], [10, true, false], [14, false, true], [18, false, false]];
        for (const [x, over, picture] of lanes) {
            const chest = over ? Y : Y + 1, hopper = over ? Y + 1 : Y;
            block(x, chest, z).setPermutation(BlockPermutation.resolve(CHEST, { "minecraft:cardinal_direction": "north" }));
            cmd(`setblock ${x} ${hopper} ${z} hopper ["facing_direction"=0]`);
            container(x, over ? hopper : chest, z).setItem(0, new ItemStack("minecraft:diamond", 9));
            if (picture) PC.faces.start(block(x, chest, z), "peek", 200);
        }
        await sleep(50);
        const moved = lanes.map(([x]) => all(x, Y)); // a chest under a hopper, or a hopper under a chest
        check("one over it and one under it move as much as without", moved.every((n) => n >= 3) && Math.abs(moved[0] - moved[1]) <= 1 && Math.abs(moved[2] - moved[3]) <= 1 && faces().length === 2, { moved, faces: faces().length });
        for (const [x, over] of lanes) PC.faces.stop(key(x, over ? Y : Y + 1, z));
        await clean();
    }, { smoke: true });

    test("two hundred of them around three players", async () => {
        await clean();
        const cx = 40, cz = Z + 15, cells = [];
        for (let y = Y; y <= Y + 2; y += 2) for (let dx = -14; dx <= 14; dx += 2) for (let dz = -14; dz <= 14; dz += 2) if (cells.length < 200 && Math.abs(dx) + Math.abs(dz) > 2) cells.push([cx + dx, y, cz + dz]);
        const players = [0, 1, 2].map((i) => spawnSim(`pc_load_${i}`, cx + i - 1, cz, 60 * i));
        /** Milliseconds per tick, over ten seconds. */
        const measure = async () => { await sleep(20); const { spent } = clock; await sleep(200); return +((clock.spent - spent) / 200).toFixed(2); };
        const none = await measure();
        cells.forEach(([x, y, z], i) => {
            block(x, y, z).setPermutation(BlockPermutation.resolve(CHEST, { "minecraft:cardinal_direction": "north" }));
            PC.place(block(x, y, z), i % 2 ? "bite" : "shuffle");
            container(x, y, z).setItem(i % 27, new ItemStack("minecraft:stone", 3));
        });
        await sleep(20);
        const before = { ...stats }, quiet = await measure(), peeks = stats.peeks - before.peeks;
        for (const t of PC.tricks.all.values()) if (t.kind === "shuffle") t.mood = { armed: { was: "", touch: false } };
        for (const p of players) p.teleport(p.location, { rotation: { x: -90, y: 0 } }); // they look up: nobody sees any of them
        const busy = await measure(), shuffles = stats.shuffles - before.shuffles;
        for (let i = 0; i < 3; i++) dropSim(`pc_load_${i}`);
        await sleep(5);
        const alone = await measure();
        info("milliseconds per tick", { none, "200 chests": quiet, "…that shuffle": busy, "nobody there": alone, peeks, shuffles });
        check("a tick stays short: a tenth of the 50 ms it may take", quiet < none + 5 && busy < none + 5 && alone < none + 2, { none, quiet, busy, alone });
        check("they did something all the while: an eye here and there, a shuffle every other tick", peeks > 0 && shuffles > 50, { peeks, shuffles });
        await clean();
    });

    // ── for the bots (bot/run_kinds.mjs): set a scene, look behind it ───────────
    const list = (c) => Array.from({ length: c.size }, (_, i) => c.getItem(i)).flatMap((it, i) => (it ? [[i, it.typeId, it.amount]] : []));
    /** @type {Record<string, (req: any, p: any) => any>} */
    const hook = {
        async area() { await clean(); return { ok: true }; },
        /** kind and, to the east of it, `second`, placed after it; items: [[slot, id, n], …], or "box": things whose insides no script can read (make_box.mjs) */
        async kind({ x, z, kind, second, facing = "north", items = [] }) {
            for (const dx of second ? [0, 1] : [0]) cmd(`setblock ${x + dx} ${Y} ${z} air`); // whoever had it open has it open no more
            await sleep(4);
            if (items === "box") {
                cmd(`structure load pc:box ${x} ${Y} ${z}`);
                PC.place(block(x, Y, z), kind);
            } else put(kind, x, z, facing);
            if (second) put(second, x + 1, z, facing);
            await sleep(2);
            const c = container(x, Y, z);
            if (items !== "box") for (const [slot, id, n] of items) c.setItem(slot, new ItemStack(id, n));
            return { size: c.size, items: list(c) };
        },
        items: ({ x, z }) => ({ items: list(container(x, Y, z)) }),
        /** Lays something into a slot, or takes out what is there; `inside`: a bundle filled through the script API, if this game can. */
        lay({ x, z, slot, item, n = 1, inside }) {
            const it = item ? new ItemStack(item, n) : undefined, bag = inside && /** @type {any} */ (it.getComponent("minecraft:inventory"))?.container;
            for (const [id, m] of inside ?? []) bag?.addItem(new ItemStack(id, m));
            container(x, Y, z).setItem(slot, it);
            return { filled: !!bag };
        },
        faces: () => ({ faces: faces() }),
        what: ({ x, z }) => ({ type: block(x, Y, z)?.typeId, kind: PC.kindAt(key(x, Y, z)), saved: world.getDynamicProperty(`prankchest:trick|${key(x, Y, z)}`) }),
        /** What the scripts know about this chest and about this player. */
        state({ x, z }, p) {
            const b = block(x, Y, z);
            return {
                tick: system.currentTick, act: act(x, z), open: b?.typeId === CHEST ? PC.eyes.open(b) : undefined, mood: PC.tricks.all.get(key(x, Y, z))?.mood?.armed, stats: { ...stats },
                ...(p ? { you: you(p), health: health(p), at: p.location, sneaking: p.isSneaking, device: p.clientSystemInfo?.platformType, level: p.playerPermissionLevel, ground: p.isOnGround } : {}),
            };
        },
        /** They have never met one of these chests. */
        forget(_, p) { forgetAll(p); return { ok: true }; },
        /** What the scripts have heard and seen since that tick. */
        heard: ({ since }, p) => ({
            taps: taps.filter((t) => t.tick >= since && t.id === p.id).map((t) => [t.tick - since, t.first, t.shut]), sneaks: taps.filter((t) => t.tick >= since && t.id === p.id).map((t) => t.sneaks), hurts: hurts.filter((h) => h.tick >= since && h.id === p.id),
        }),
        curious({ x, z }) { const s = trick(x, z).mood.shy; s.next = 0; s.looks = 3; return { ok: true }; },
        show({ x, z, act: a, ticks }) { return { on: !!PC.faces.start(block(x, Y, z), a, ticks) }; },
        hide({ x, z }) { PC.faces.stop(key(x, Y, z)); return { ok: true }; },
        /** So many shuffles at once, without waiting for anybody to look away; `every` tick one more for `ticks`, if given. */
        async shuffle({ x, z, times = 1, touch = false }) {
            const t = trick(x, z), before = stats.shuffles;
            for (let i = 0; i < times; i++) {
                t.mood = { armed: { was: "", touch } };
                const now = system.currentTick;
                PC.shuffle.look(t, now, true);
                PC.shuffle.look(t, now + RULES.unseenToShuffle, true);
                PC.faces.stop(t.key);
            }
            return { n: stats.shuffles - before };
        },
        /** Its things change places every tick for a while, as if it shuffled under somebody's hands. */
        storm({ x, z, ticks }) {
            const box = container(x, Y, z);
            for (let k = 0; k < ticks; k++) system.runTimeout(() => {
                for (const [from, to] of rearrange(Array.from({ length: 27 }, (_, i) => box.getItem(i)?.typeId), Math.random, k % 2 === 0)) box.swapItems(from, to, box);
            }, k);
            return { ok: true };
        },
        /** Everything in the chest, in the player's hands and on the ground around it. */
        total({ x, z }, p) {
            const n = {}, add = (it) => { if (it) n[it.typeId] = (n[it.typeId] ?? 0) + it.amount; }, all = (c) => { for (let i = 0; i < c.size; i++) add(c.getItem(i)); };
            all(container(x, Y, z));
            all(p.getComponent("minecraft:inventory").container);
            add(p.getComponent("minecraft:cursor_inventory")?.item);
            for (const e of dim().getEntities({ type: "minecraft:item", location: { x, y: Y, z }, maxDistance: 12 })) add(e.getComponent("minecraft:item").itemStack);
            return { n: Object.fromEntries(Object.entries(n).sort()) };
        },
        mode({ mode }, p) { p.setGameMode(mode); return { ok: true }; },
        hearts({ hearts, golden }, p) {
            p.removeEffect("minecraft:absorption");
            if (golden) p.addEffect("minecraft:absorption", 200, { amplifier: 0 });
            p.getComponent("minecraft:health").setCurrentValue(hearts * 2);
            return { health: health(p) };
        },
        /** Cheats are off in the bots' world, but not for scripts. */
        run: ({ run }) => ({ n: dim().runCommand(run).successCount }),
    };
    return { hook };
}

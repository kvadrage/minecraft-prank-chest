// P-Book — the forms (server-ui). Thin layer: page content comes from guide_content.js,
// values and rights from main.js through `ctx` (no import of main.js, so no import cycle).
//
// Forms: action forms use only title + body + buttons (the body carries all text), so a
// button's index never depends on how a client counts headers/labels; the modal form for a
// custom delay has exactly one control (the error, if any, is shown in its label).
//
// Rights: operators see the delay/settings buttons, the counters and the chest check; everyone
// holding the book can read the rules. Rights are checked again before every change.

import { system, GameMode, PlayerPermissionLevel, ItemStack } from "@minecraft/server";
import { ActionFormData, ModalFormData, MessageFormData, FormCancelationReason } from "@minecraft/server-ui";
import { tr, cat, lines, ICON, BULLET, KIND_PAGES, RECIPES, WBW_SECTIONS, sectionLines, HOW_PAGES, SAFE_LINES, TIP_LINES, UPDATE_STEPS, TWO_VERSIONS_STEPS } from "./guide_content.js";
import { OPTIONS, defaults, durationRaw, gameTimeName, parseDelay, TICKS_PER_SECOND } from "./settings.js";
import { KINDS } from "./kinds.js";

/**
 * @typedef {{
 *   version: string,
 *   asleep: () => boolean,
 *   working: () => boolean,
 *   settings: { delay: number, sound: boolean, worse: boolean, bite: boolean, shuffle: boolean, debug: boolean },
 *   saveSettings: () => void,
 *   switchTo: (id: "sound" | import("./kinds.js").Kind, on: boolean) => void,
 *   isAdmin: (player: any) => boolean,
 *   summary: () => { chests: number, waiting: number, bite: number, shuffle: number },
 *   table: () => Map<string, string[]>,
 *   targets: (id: string) => string[] | undefined,
 *   nameOf: (id: string) => any,
 *   log: (msg: string) => void,
 *   onShow?: (page: string, player: any) => void,
 * }} BookContext
 * switchTo: switches the sound or one kind of chest on or off, and saves it
 *
 * @typedef {{
 *   prank: boolean, double: boolean, unsure?: boolean, both: boolean, loaded: boolean, waiting: number, settled: number, nextIn?: number,
 *   here?: import("./kinds.js").Kind, there?: import("./kinds.js").Kind,
 *   quietHere?: string, quietThere?: string, calm?: number }} ChestInfo
 * What the chest check shows. prank … nextIn: the P-Chest in it, if there is one (both: both halves are). here: the kind of the
 * tapped block, there: of the other half (undefined = a normal chest); unsure: there is no telling now which block that is.
 * quiet…: why it keeps still (quiet.js). calm: for how many more ticks biting chests leave this player alone.
 */

const PAGE_TURN = "item.book.page_turn";
const BUSY_RETRIES = 240; // × 5 ticks = 60 s: the chat (after a command) or another screen is still open
const BUSY_HINT_AFTER = 6; // then tell the player once to close it
const SEEN_TICKS = 20; // the window about two versions counts as read after a second on the screen
const HOTBAR = 9; // the first slots of an inventory
const BOOK = "prankchest:book";

const sleep = (ticks) => new Promise((r) => system.runTimeout(() => r(undefined), ticks));

/** The form classes in use — the E2E test build swaps in recording fakes (a scripted player). */
const REAL_UI = { ActionFormData, ModalFormData, MessageFormData };
let UI = REAL_UI;
/** @param {typeof REAL_UI | undefined} ui fakes with the same methods, or undefined for the real ones */
export function useFormClasses(ui) {
    UI = ui ?? REAL_UI;
}

/** @param {BookContext} ctx */
export function createBook(ctx) {
    /** Show a form; wait while the player's screen is busy (chat still closing, …). */
    async function show(form, player, page) {
        const asleep = () => page !== "two" && ctx.asleep(); // another version works here now: no form, no answer
        ctx.onShow?.(page, player);
        for (let i = 0; i < BUSY_RETRIES; i++) {
            if (asleep()) return undefined;
            let r;
            const shown = system.currentTick;
            try {
                r = await form.show(player);
            } catch (e) {
                ctx.log(`form ${page} not shown: ${e}`);
                return undefined; // player left, server stopping, …
            }
            if (r.canceled && r.cancelationReason === FormCancelationReason.UserBusy) {
                if (i === BUSY_HINT_AFTER && page !== "two") {
                    try {
                        player.sendMessage(tr("prankchest.book.close_chat"));
                    } catch { /* player left */ }
                }
                await sleep(5);
                continue;
            }
            // gone at once: the game closed it (a loading screen, another window), nobody has read it
            if (page === "two" && r.canceled && system.currentTick - shown < SEEN_TICKS) return undefined;
            return asleep() ? undefined : r;
        }
        return undefined;
    }

    function turn(player) {
        try {
            player.playSound(PAGE_TURN, { volume: 0.6 }); // only the reader hears it
        } catch { /* cosmetic */ }
    }

    /**
     * Action form from a list of buttons [{ label, icon, go }]; runs the chosen button's go().
     * @param {any} player
     * @param {string} page
     * @param {any} title
     * @param {any} body
     * @param {{ label: any, icon?: string, go: () => any }[]} buttons
     */
    async function menu(player, page, title, body, buttons) {
        const f = new UI.ActionFormData().title(title).body(body);
        for (const b of buttons) f.button(b.label, b.icon);
        const r = await show(f, player, page);
        if (!r || r.canceled || r.selection === undefined) return;
        const b = buttons[r.selection];
        if (!b) return;
        turn(player);
        await b.go();
    }

    const back = (go) => ({ label: tr("prankchest.book.btn.back"), icon: ICON.back, go });

    // ── A chest from the book ──────────────────────────────────────────────────
    const isCreative = (player) => player.getGameMode() === GameMode.Creative;

    /** In Creative everybody has these chests in the inventory anyway. A visitor couldn't place one. */
    const canTake = (player) => ctx.working() && player.isValid && isCreative(player) && player.playerPermissionLevel !== PlayerPermissionLevel.Visitor;

    /** The button that hands out one of them. The book closes, and the chest is in the hand, ready to be placed. @param {import("./kinds.js").Kind} kind */
    const take = (player, kind) => ({
        label: tr(`prankchest.book.take.${kind}`), icon: ICON[kind],
        go() {
            const { item, name } = KINDS[kind];
            try {
                if (!canTake(player)) return; // no longer in Creative, for example
                const bag = player.getComponent("minecraft:inventory").container, hand = player.selectedSlotIndex;
                if (bag.addItem(new ItemStack(item, 1))) return player.sendMessage(tr("prankchest.book.no_space"));
                // With the book still in the hand the next tap would open it again. If the hotbar is full, the two change places.
                const slot = [...Array(bag.size).keys()].find((i) => bag.getItem(i)?.typeId === item) ?? 0;
                if (slot < HOTBAR) player.selectedSlotIndex = slot;
                else if (bag.getItem(hand)?.typeId === BOOK) bag.swapItems(slot, hand, bag);
                player.onScreenDisplay.setActionBar(cat(tr(name), " +1"));
            } catch (e) {
                ctx.log(`no ${kind} from the book: ${e}`);
            }
        },
    });

    // ── Main page ──────────────────────────────────────────────────────────────
    async function openMain(player) {
        const admin = ctx.isAdmin(player);
        /** @type {any[]} */
        const body = [tr("prankchest.book.three"), tr(canTake(player) ? "prankchest.book.pick" : isCreative(player) ? "prankchest.book.find" : "prankchest.book.craft")];
        if (admin) {
            const s = ctx.summary();
            body.push(cat("\n§7", tr("prankchest.book.count", String(s.chests), String(s.bite), String(s.shuffle)), "§r"));
        }
        const buttons = [
            { label: tr(KINDS.worse.name), icon: ICON.worse, go: () => openWorse(player) },
            { label: tr(KINDS.bite.name), icon: ICON.bite, go: () => openKind(player, "bite") },
            { label: tr(KINDS.shuffle.name), icon: ICON.shuffle, go: () => openKind(player, "shuffle") },
            { label: tr("prankchest.book.btn.tips"), icon: ICON.tips, go: () => openTips(player) },
        ];
        if (admin) buttons.push({ label: tr("prankchest.book.btn.settings"), icon: ICON.settings, go: () => openSettings(player, () => openMain(player)) });
        await menu(player, "main", cat(tr("prankchest.book.title"), " ", ctx.version), lines(...body), buttons);
    }

    // ── The chests ─────────────────────────────────────────────────────────────
    /** The P-Chest: a chapter of its own. */
    async function openWorse(player) {
        const admin = ctx.isAdmin(player), on = ctx.settings.worse;
        /** @type {any[]} */
        const body = [tr("prankchest.book.intro")];
        if (!on) body.unshift(cat("§7", tr("prankchest.quiet.off")), admin && cat("§7", tr("prankchest.settings.again"))); // what follows isn't true now
        else if (admin) {
            const s = ctx.summary();
            body.push(cat("\n§7", tr("prankchest.book.stats", String(s.chests), String(s.waiting), durationRaw(ctx.settings.delay)), "§r"));
        }
        const buttons = [];
        if (canTake(player)) buttons.push(take(player, "worse"));
        else body.push(tr("prankchest.how.1.craft"));
        if (admin) {
            buttons.push(toggle(player, "worse", () => openWorse(player)),
                { label: tr("prankchest.book.btn.delay", durationRaw(ctx.settings.delay)), icon: ICON.delay, go: () => openDelay(player, () => openWorse(player)) });
        }
        buttons.push(
            { label: tr("prankchest.book.btn.how"), icon: ICON.how, go: () => openHow(player, 0) },
            { label: tr("prankchest.book.btn.wbw"), icon: ICON.wbw, go: () => openWbw(player) },
            { label: tr("prankchest.book.btn.safe"), icon: ICON.safe, go: () => openSafe(player) },
            back(() => openMain(player)),
        );
        await menu(player, "worse", tr(KINDS.worse.name), lines(...body), buttons);
    }

    /** The P-Chomper and the P-Shuffler: one page. @param {"bite" | "shuffle"} kind */
    async function openKind(player, kind) {
        const admin = ctx.isAdmin(player), on = ctx.settings[kind], takes = canTake(player);
        const ls = KIND_PAGES[kind].filter((l) => (admin || !l.admin) && (on || !l.on) && !(takes && l.room)).map((l) => cat(BULLET, tr(l.key)));
        if (!on) ls.unshift(cat("§7", tr("prankchest.quiet.off"))); // what follows isn't true now
        const buttons = [];
        if (takes) buttons.push(take(player, kind));
        if (admin) buttons.push(toggle(player, kind, () => openKind(player, kind)));
        if (takes) buttons.push({ label: tr("prankchest.book.btn.craft"), icon: ICON.craft, go: () => openRecipe(player, kind) });
        await menu(player, kind, tr(KINDS[kind].name), lines(...ls), [...buttons, back(() => openMain(player))]);
    }

    /** @param {"bite" | "shuffle"} kind */
    async function openRecipe(player, kind) {
        await menu(player, `${kind}.craft`, tr(KINDS[kind].name), cat(BULLET, tr(RECIPES[kind])), [back(() => openKind(player, kind))]);
    }

    /** A button that switches a setting on or off and shows the page again. @param {"sound" | import("./kinds.js").Kind} id */
    function toggle(player, id, again) {
        const on = ctx.settings[id], sound = id === "sound";
        return {
            label: sound ? tr(on ? "prankchest.settings.btn.sound_on" : "prankchest.settings.btn.sound_off") :
                tr(on ? "prankchest.settings.btn.on" : "prankchest.settings.btn.off", tr(KINDS[id].name)),
            icon: sound ? (on ? ICON.soundOn : ICON.soundOff) : ICON[id],
            go: () => {
                if (!ctx.isAdmin(player)) return;
                ctx.switchTo(id, !on);
                if (sound) player.sendMessage(tr(on ? "prankchest.settings.sound.off" : "prankchest.settings.sound.on"));
                return again();
            },
        };
    }

    // ── How it works ───────────────────────────────────────────────────────────
    async function openHow(player, i) {
        const admin = ctx.isAdmin(player);
        /** @type {any[]} */
        const text = [];
        for (const l of HOW_PAGES[i]) {
            const key = l.admin && !admin ? l.other : l.key;
            if (!key) continue;
            text.push(key === "prankchest.how.2.worse" ? tr(key, durationRaw(ctx.settings.delay)) : tr(key));
        }
        text.push(cat("§7", tr("prankchest.book.page", String(i + 1), String(HOW_PAGES.length)), "§r"));
        const buttons = [];
        if (i + 1 < HOW_PAGES.length) buttons.push({ label: tr("prankchest.book.btn.next"), icon: ICON.next, go: () => openHow(player, i + 1) });
        buttons.push(back(() => (i ? openHow(player, i - 1) : openWorse(player))));
        await menu(player, `how${i + 1}`, tr("prankchest.how.title"), lines(...text.map((t) => cat(BULLET, t)).slice(0, -1), text[text.length - 1]), buttons);
    }

    // ── What becomes what ──────────────────────────────────────────────────────
    async function openWbw(player) {
        const buttons = WBW_SECTIONS.map((s) => ({ label: tr(`prankchest.wbw.${s.id}`), icon: s.icon, go: () => openSection(player, s) }));
        buttons.push(back(() => openWorse(player)));
        await menu(player, "wbw", tr("prankchest.wbw.title"), tr("prankchest.wbw.intro"), buttons);
    }

    async function openSection(player, s) {
        const ls = sectionLines(s, ctx.table(), ctx.targets, ctx.nameOf);
        await menu(player, `wbw.${s.id}`, tr(`prankchest.wbw.${s.id}`), lines(...ls.map((l) => cat(BULLET, l))), [back(() => openWbw(player))]);
    }

    // ── Never touched / tips ───────────────────────────────────────────────────
    async function openSafe(player) {
        await menu(player, "safe", tr("prankchest.safe.title"), lines(...SAFE_LINES.map((k) => cat(BULLET, tr(k)))), [back(() => openWorse(player))]);
    }

    async function openTips(player) {
        const admin = ctx.isAdmin(player);
        const ls = TIP_LINES.filter((t) => admin || !t.admin).map((t) => cat(BULLET, tr(t.key)));
        await menu(player, "tips", tr("prankchest.tips.title"), lines(...ls), [back(() => openMain(player))]);
    }

    // ── Settings (operators) ───────────────────────────────────────────────────
    /** @param {(() => any) | undefined} up where "Back" goes (undefined = close) */
    async function openSettings(player, up) {
        if (!ctx.isAdmin(player)) return;
        const buttons = [];
        for (const o of OPTIONS) {
            if (o.hidden) continue;
            if (o.id === "delay") {
                buttons.push({ label: tr("prankchest.book.btn.delay", durationRaw(ctx.settings.delay)), icon: o.icon, go: () => openDelay(player, () => openSettings(player, up)) });
            } else buttons.push(toggle(player, /** @type {"sound" | import("./kinds.js").Kind} */ (o.id), () => openSettings(player, up)));
        }
        buttons.push({ label: tr("prankchest.settings.btn.reset"), icon: ICON.reset, go: () => confirmReset(player, up) });
        buttons.push({ label: tr("prankchest.version.title", ctx.version), icon: ICON.version, go: () => openVersion(player, up) });
        if (up) buttons.push(back(up));
        await menu(player, "settings", tr("prankchest.settings.title"), lines(tr("prankchest.settings.about"), !ctx.settings.worse && tr("prankchest.settings.again")), buttons);
    }

    /** Which version runs here and how to update it: the game keeps the old one switched on. */
    async function openVersion(player, up) {
        if (!ctx.isAdmin(player)) return;
        await menu(player, "version", tr("prankchest.version.title", ctx.version),
            lines(tr("prankchest.version.where"), cat("\n", tr("prankchest.version.how")), ...UPDATE_STEPS.map((k) => tr(k))),
            [back(() => openSettings(player, up))]);
    }

    /**
     * An older version is active in this world as well, so this one does nothing: say which to remove, and where.
     * @returns {Promise<boolean>} whether the player has seen it
     */
    async function openTwoVersions(player) {
        const f = new UI.ActionFormData()
            .title(tr("prankchest.two.title", ctx.version))
            .body(lines(tr("prankchest.two.intro"), ...TWO_VERSIONS_STEPS.map((k, i) => cat(i ? "" : "\n", tr(k, ctx.version)))))
            .button(tr("prankchest.two.ok"), ICON.check);
        return !!(await show(f, player, "two"));
    }

    async function confirmReset(player, up) {
        const f = new UI.MessageFormData()
            .title(tr("prankchest.settings.reset.title"))
            .body(tr("prankchest.settings.reset.values", durationRaw(defaults().delay)))
            .button1(tr("prankchest.settings.reset.no"))
            .button2(tr("prankchest.settings.reset.yes"));
        const r = await show(f, player, "reset");
        if (r && !r.canceled && r.selection === 1 && ctx.isAdmin(player)) {
            const d = defaults();
            for (const o of OPTIONS) if (!o.hidden && !o.stays) ctx.settings[o.id] = d[o.id];
            ctx.saveSettings();
            player.sendMessage(tr("prankchest.settings.reset.done", durationRaw(ctx.settings.delay)));
        }
        await openSettings(player, up);
    }

    /** Preset buttons, current one ticked, then "Custom…". */
    async function openDelay(player, up) {
        if (!ctx.isAdmin(player)) return;
        const cur = ctx.settings.delay;
        const opt = OPTIONS.find((o) => o.id === "delay");
        const buttons = [];
        for (const ticks of opt?.presets ?? []) {
            const g = gameTimeName(ticks);
            // No colour codes on buttons: they are light grey (#C6C6C6) and turn green while pressed, and a
            // coloured caption is unreadable on one of them (retail 1.26.70.3: §7 grey was 1.4:1, §2 green 1.8:1).
            // No "✔" either: it isn't in the pixel font, so that label was drawn small and thin. The check icon
            // marks the current preset.
            const label = cat(durationRaw(ticks), g ? cat(" ", tr(`prankchest.delay.game_${g}`)) : "");
            buttons.push({ label, icon: ticks === cur ? ICON.check : ICON.delay, go: () => setDelay(player, ticks, up) });
        }
        buttons.push({ label: tr("prankchest.delay.custom"), icon: ICON.custom, go: () => customDelay(player, up) });
        buttons.push(back(up));
        await menu(player, "delay", tr("prankchest.delay.title"),
            lines(tr("prankchest.delay.body", durationRaw(cur)), cat("§7", tr("prankchest.delay.note"), "§r")), buttons);
    }

    async function setDelay(player, ticks, up) {
        if (!ctx.isAdmin(player)) return;
        ctx.settings.delay = ticks;
        ctx.saveSettings();
        player.sendMessage(tr("prankchest.delay.set", durationRaw(ticks)));
        await up();
    }

    async function customDelay(player, up, error, typed) {
        if (!ctx.isAdmin(player)) return;
        const label = error ? lines(tr(error), tr("prankchest.delay.custom.label")) : tr("prankchest.delay.custom.label");
        const secs = ctx.settings.delay / TICKS_PER_SECOND;
        const f = new UI.ModalFormData()
            .title(tr("prankchest.delay.custom.title"))
            .textField(label, tr("prankchest.delay.custom.placeholder"), { defaultValue: typed ?? String(Math.round(secs * 10) / 10) });
        const r = await show(f, player, "delay.custom");
        if (!r || r.canceled) return openDelay(player, up);
        const text = String(r.formValues?.find((v) => typeof v === "string") ?? "");
        const p = parseDelay(text);
        if ("error" in p) return customDelay(player, up, `prankchest.delay.error.${p.error}`, text);
        return setDelay(player, p.ticks, up);
    }

    // ── Chest check (operators, tap a chest with the book) ─────────────────────
    /** @param {ChestInfo} info */
    const thisHalf = (info) => tr(info.here === "worse" ? "prankchest.inspect.prank" : `prankchest.check.${info.here ?? "plain"}`);

    /** Which chest it is: of a double one the tapped half first, then the other. Why one of them keeps still stands below it. @param {ChestInfo} info */
    function whichChest(info) {
        const isNew = (kind) => kind === "bite" || kind === "shuffle", off = !ctx.settings.worse;
        const why = (quiet) => quiet && cat("§7", tr(`prankchest.quiet.${quiet}`), "§r");
        if (!isNew(info.here) && !isNew(info.there)) {
            if (!info.prank) return [tr("prankchest.inspect.normal")];
            if (info.both) return [tr("prankchest.inspect.double_both"), why(info.quietHere)];
            if (!info.double) return [tr("prankchest.inspect.prank"), why(info.quietHere)];
            if (!off) return [tr("prankchest.inspect.double_one")]; // it says what gets worse, so not while that is switched off
        }
        const other = info.there === "worse" && off ? "worse_off" : info.there ?? "plain", ls = [thisHalf(info), why(info.quietHere)];
        if (info.double) ls.push(tr(`prankchest.check.other_${other}`), why(info.quietThere));
        const bites = (info.here === "bite" && !info.quietHere) || (info.there === "bite" && !info.quietThere);
        const calm = roughly(info.calm);
        if (bites && calm) ls.push(tr("prankchest.check.calm", durationRaw(calm)));
        return ls;
    }

    /** Whole minutes, the last one in seconds. Rounded down: it is a promise. */
    function roughly(ticks) {
        const unit = ticks > 60 * TICKS_PER_SECOND ? 60 * TICKS_PER_SECOND : TICKS_PER_SECOND;
        return Math.floor(ticks / unit) * unit;
    }

    /** @param {any} player @param {ChestInfo} info */
    async function openInspect(player, info) {
        if (!ctx.isAdmin(player)) return;
        const ls = info.unsure ? [thisHalf(info), tr("prankchest.inspect.unloaded")] : whichChest(info);
        if (!info.unsure && info.prank && ctx.settings.worse) {
            if (!info.loaded) ls.push(tr("prankchest.inspect.unloaded"));
            else if (!info.waiting) ls.push(tr("prankchest.inspect.none_waiting"));
            else if (info.nextIn !== undefined && info.nextIn > 0) ls.push(tr("prankchest.inspect.waiting", String(info.waiting), durationRaw(info.nextIn)));
            else ls.push(tr("prankchest.inspect.waiting_soon", String(info.waiting)));
            if (info.loaded && info.settled) ls.push(cat("§7", tr("prankchest.inspect.settled", String(info.settled)), "§r"));
        }
        await menu(player, "inspect", tr("prankchest.inspect.title"), lines(...ls), [
            { label: tr("prankchest.book.title"), icon: ICON.how, go: () => openMain(player) },
        ]);
    }

    return { openMain, openWorse, openKind, openSettings, openDelay, openInspect, openVersion, openTwoVersions };
}

#!/usr/bin/env node
// The in-game checklist (QUESTIONS.md V1–V9, plus V10: vanilla /give feedback) played by REAL clients (bedrock-protocol bots) on the test
// BDS: started by tests/e2e/run.sh --bots (cheats OFF, joiners are Members, the bot host is op-ed from the
// console like a real server owner would). Prints `PRANK_E2E {...}` lines like the in-server suite.
//
// Real here (unlike the scripted player): the engine's own permission and cheats checks, the commands a
// client sees, the forms as the client receives them (server-ui's own serialization), chat as sent to the
// client, sounds as broadcast, item use and block placement from a client.
import { Bot, hook, consoleCmd, serverLog, check, info, out, setTest, results, sleep, hasKey, nodeOf, argOf, durArg, durText, textOf, lineCount, keysOf } from "./lib.mjs";
import { useItem, useItemOn, selectSlot, attachInventory } from "./items.mjs";

const Y = -60, FLOOR = -61, Z = 28;
const BOOK = "prankchest:book", PCHEST = "prankchest:prank_chest";
const titled = (f, key) => !!f && hasKey(f.title, key);
const MAIN = ["P-Chest", "P-Chomper", "P-Shuffler", "prankchest.book.btn.tips"];
const WORSE = ["prankchest.book.btn.how", "prankchest.book.btn.wbw", "prankchest.book.btn.safe", "prankchest.book.btn.back"];
/** The pages of the two other chests, as an operator reads them (the last line of the first one is for operators only). */
const BITE_PAGE = ["tap", "eye", "sneak", "bone", "craft", "again"].map((k) => `prankchest.chomper.${k}`);
const SHUFFLE_PAGE = ["what", "smile", "free", "sneak", "craft"].map((k) => `prankchest.shuffler.${k}`);
/** Does the page say exactly this, one line each, in this order? */
const reads = (f, keys) => !!f && keysOf(f.body).join() === keys.join() && lineCount(f.body) === keys.length;
/** Has the form these buttons in this order, and no others? */
const buttonsAre = (f, keys) => f?.buttons?.length === keys.length && keys.every((k, i) => hasKey(f.buttons[i].text, k));

/** Log a received form in the renderer's format (tests/e2e/render_forms.mjs). */
function logForm(test, player, f) {
    if (!f) return;
    out({ test, form: { kind: f.kind, player, title: f.title, body: f.body, buttons: f.buttons, fields: f.fields, b1: f.b1, b2: f.b2, real: true } });
}
let TEST = "";
const T = (name) => { TEST = name; setTest(name); };
/** Next form, logged. */
async function form(bot, ms) {
    const f = await bot.nextForm(ms);
    logForm(TEST, bot.name, f);
    return f;
}

async function main() {
    serverLog.start();
    await sleep(500);
    const host = new Bot("BotHost"), guest = new Bot("BotGuest");
    try {
        // ── V1 ──────────────────────────────────────────────────────────────
        T("bot V1: a real host gets the P-Book, a Member doesn't");
        await hook("setup", { delay: 1000 });
        await hook("bookGiven", { clear: true });
        await guest.connect();
        await hook("mode", { name: guest.name, mode: "Survival" }); // the server's own is creative
        attachInventory(guest);
        await sleep(3500); // past the 40-tick auto-give
        let g = await hook("player", { name: guest.name });
        check("V1 a Member who joins (real client) gets no book", g.books === 0 && !g.isAdmin, g);
        check("V1 …and is a Member for the engine (member / normal commands)", guest.abilities?.perm === "member" && guest.abilities?.cmd === "normal", guest.abilities);
        await host.connect();
        await hook("mode", { name: host.name, mode: "Survival" });
        attachInventory(host);
        const c0 = host.chat.length;
        consoleCmd(`op ${host.name}`); // the world's owner is an operator
        for (let i = 0; i < 40 && host.abilities?.perm !== "operator"; i++) await sleep(100);
        check("V1 op-ed from the console, the host is a real Operator (operator / operator)", host.abilities?.perm === "operator" && host.abilities?.cmd === "operator", host.abilities);
        let h = await hook("player", { name: host.name });
        check("V1 …and the add-on sees an Operator (playerPermissionLevel 2)", h.isAdmin && h.perm === 2, h);
        for (let i = 0; i < 40 && h.books === 0; i++) { await sleep(150); h = await hook("player", { name: host.name }); }
        if (h.books === 0) {
            info("V1 the op came after the 2-s auto-give window — give it the way a rejoin would", h);
            await hook("autogive", { name: host.name });
            h = await hook("player", { name: host.name });
        }
        check("V1 the host has the P-Book, kept on death", h.books === 1 && h.keepOnDeath === true, h);
        check("V1 the world counts it as given", (await hook("bookGiven")).given === true);
        await sleep(500);
        const welcome = host.chatWith(c0, "prankchest.book.welcome");
        check("V1 chat (as the client gets it): «Тебе выдана P-книга…»", welcome.length === 1, host.chat.slice(c0).map((c) => c.message));
        for (let i = 0; i < 40 && host.findSlot(BOOK) < 0; i++) await sleep(100);
        check("V1 the client got the book item in its hotbar (as the server sent it)", host.findSlot(BOOK) >= 0, host.inv.slice(0, 9).map((it) => host.nameOf(it) ?? null));

        // ── V2 ──────────────────────────────────────────────────────────────
        T("bot V2: the real book forms");
        await hook("chest", { x: 90, z: Z, kind: "prank", items: [[0, "minecraft:diamond", 2]] });
        await hook("tp", { name: host.name, x: 88, z: Z - 3 });
        await sleep(600);
        let opened = false;
        const bs = (await hook("player", { name: host.name })).bookSlot;
        if (await selectSlot(host, bs)) opened = await useItem(host);
        let f = opened ? await form(host, 6000) : undefined;
        check("V2 using the book in the air opens the main page (real item use)", titled(f, "prankchest.book.title"), { opened, form: f?.title });
        if (!f) {
            await hook("open", { name: host.name, page: "main" });
            f = await form(host);
        }
        const stats = await hook("stats");
        const pictures = (p) => p.buttons.filter((b) => !hasKey(b.text, "prankchest.book.btn.back")).every((b) => b.iconType === "path" && /^textures\//.test(b.icon ?? ""));
        check("V2 the main page as the client gets it: 5 buttons in order, each with a vanilla texture path", buttonsAre(f, [...MAIN, "prankchest.book.btn.settings"]) && pictures(f), f?.buttons);
        check("V2 …what this is, how to get one in Survival, which version runs, and how many chests there are", hasKey(f?.body, "prankchest.book.three") && hasKey(f?.body, "prankchest.book.craft") &&
            /\d+\.\d+\.\d+/.test(textOf(f?.title)) && Number(argOf(f?.body, "prankchest.book.count", 0)) >= 1, { title: f?.title, body: f?.body });
        host.press(f, "P-Chest");
        f = await form(host);
        check("V2 the P-Chest's page: its switch, delay, the three rule chapters, back", titled(f, "P-Chest") && buttonsAre(f, ["prankchest.settings.btn.on", "prankchest.book.btn.delay", ...WORSE]) && hasKey(f.buttons[0].text, "P-Chest") && pictures(f), f?.buttons);
        check("V2 counters: delay 50 s and at least one stack waiting", durArg(f?.body, "prankchest.book.stats", 2) === "50 s" && Number(argOf(f?.body, "prankchest.book.stats", 1)) >= 1, f?.body);
        host.press(f, "prankchest.book.btn.back");
        f = await form(host);
        // busy: the client says "busy" (chat open) → the add-on tries again
        const c1 = host.chat.length;
        host.answer(f, "busy");
        let again = await form(host, 4000);
        check("V2 answered 'busy', the form comes again", titled(again, "prankchest.book.title"), again?.title);
        for (let i = 0; i < 6 && again; i++) { host.answer(again, "busy"); again = await form(host, 4000); }
        await sleep(300);
        check("V2 …and the chat says once to close it", host.chatWith(c1, "prankchest.book.close_chat").length === 1, host.chat.slice(c1).map((c) => c.message));
        host.answer(again, "close");
        check("V2 closing the form ends it (nothing else comes)", await host.noForm(1500));
        info("V2 server stats", stats.stats);

        // ── V3 ──────────────────────────────────────────────────────────────
        T("bot V3: every page, pressed through by a real client");
        await hook("open", { name: host.name, page: "worse" });
        f = await form(host);
        host.press(f, "prankchest.book.btn.how");
        const how = [];
        for (let i = 0; i < 3; i++) {
            const p = await form(host);
            how.push(p);
            if (i < 2) host.press(p, "prankchest.book.btn.next");
        }
        check("V3 How it works: 3 pages, page numbers 1–3 of 3", how.every((p, i) => titled(p, "prankchest.how.title") && argOf(p.body, "prankchest.book.page", 0) === String(i + 1)), how.map((p) => p?.title));
        check("V3 page 2 names the delay (50 s); page 3 tells a broken P-chest drops a P-chest (operator)", durArg(how[1]?.body, "prankchest.how.2.worse", 0) === "50 s" && hasKey(how[2]?.body, "prankchest.how.3.break"));
        host.press(how[2], "prankchest.book.btn.back");
        f = await form(host);
        host.press(f, "prankchest.book.btn.back");
        f = await form(host);
        host.press(f, "prankchest.book.btn.back");
        f = await form(host);
        check("V3 Back, Back, Back → the P-Chest's page", titled(f, "P-Chest"));
        host.press(f, "prankchest.book.btn.wbw");
        let list = await form(host);
        const SECTIONS = ["ingots", "ores", "blocks", "food", "tools", "armor", "horse", "stone", "other"];
        const pages = [];
        for (const s of SECTIONS) {
            host.press(list, `prankchest.wbw.${s}`);
            const p = await form(host);
            pages.push(p);
            host.press(p, "prankchest.book.btn.back");
            list = await form(host);
        }
        check("V3 What becomes what: all 9 sections reached and back", pages.every((p, i) => titled(p, `prankchest.wbw.${SECTIONS[i]}`)) && titled(list, "prankchest.wbw.title"), pages.map((p) => p?.title));
        check("V3 every section has 1–6 lines", pages.every((p) => p && lineCount(p.body) >= 1 && lineCount(p.body) <= 6), pages.map((p) => p && lineCount(p.body)));
        host.press(list, "prankchest.book.btn.back");
        f = await form(host);
        host.press(f, "prankchest.book.btn.safe");
        const safe = await form(host);
        host.press(safe, "prankchest.book.btn.back");
        f = await form(host);
        for (const [now, next, is] of [["on", "off", false], ["off", "on", true]]) {
            host.press(f, `prankchest.settings.btn.${now}`);
            f = await form(host);
            const st = await hook("settings"), says = ["prankchest.quiet.off", "prankchest.settings.again", "prankchest.book.stats"].map((k) => hasKey(f?.body, k));
            check(`V3 the switch on the P-Chest's page: ${next}`, st.settings.worse === is && (st.stored.worse === false) === !is && titled(f, "P-Chest") && hasKey(f.buttons[0].text, `prankchest.settings.btn.${next}`) &&
                JSON.stringify(says) === JSON.stringify([!is, !is, is]), { st, body: f?.body, buttons: f?.buttons });
        }
        host.press(f, "prankchest.book.btn.back");
        f = await form(host);
        check("V3 Back from the P-Chest's page → the main page", titled(f, "prankchest.book.title"));
        for (const [title, key, all] of [["P-Chomper", "bite", BITE_PAGE], ["P-Shuffler", "shuffle", SHUFFLE_PAGE]]) {
            // switched off, a page says so first and leaves out how to be safe from the chest, and how to see another bite
            const off = ["prankchest.quiet.off", ...all.filter((k) => !/sneak|again/.test(k))];
            host.press(f, title);
            let p = await form(host);
            check(`V3 the ${title}'s page: every rule in its order, the switch, Back`, titled(p, title) && reads(p, all) && buttonsAre(p, ["prankchest.settings.btn.on", "prankchest.book.btn.back"]) && hasKey(p.buttons[0].text, title), p);
            host.press(p, "prankchest.settings.btn.on");
            p = await form(host);
            check("V3 …switched off", (await hook("settings")).settings[key] === false && hasKey(p?.buttons?.[0]?.text, "prankchest.settings.btn.off") && reads(p, off), p);
            host.press(p, "prankchest.settings.btn.off");
            p = await form(host);
            check("V3 …and on again", (await hook("settings")).settings[key] === true && hasKey(p?.buttons?.[0]?.text, "prankchest.settings.btn.on") && reads(p, all), p);
            host.press(p, "prankchest.book.btn.back");
            f = await form(host);
        }
        host.press(f, "prankchest.book.btn.tips");
        const tips = await form(host);
        check("V3 Never touched: 6 lines; Tips for an operator: 5 lines", safe && lineCount(safe.body) === 6 && tips && lineCount(tips.body) === 5);
        host.answer(tips, "close");

        // ── V4 ──────────────────────────────────────────────────────────────
        T("bot V4: delay presets and Custom… through real forms");
        await hook("open", { name: host.name, page: "worse" });
        f = await form(host);
        host.press(f, "prankchest.book.btn.delay");
        let dp = await form(host);
        check("V4 the delay page: 7 presets + Custom… + Back; only 50 s has the check icon, no ✔ glyph", dp?.buttons?.length === 9 &&
            dp.buttons.slice(0, 7).every((b, i) => (b.icon === "textures/ui/check") === (i === 2) && !textOf(b.text).includes("✔")), dp?.buttons?.map((b) => [durText(b.text), b.icon]));
        const c2 = host.chat.length;
        host.answer(dp, 0); // «10 с»
        f = await form(host);
        let st = await hook("settings");
        check("V4 tap «10 с» → 10 s, saved", st.settings.delay === 200 && st.stored.delay === 200, st);
        await sleep(300);
        check("V4 chat «Задержка: 10 с»", host.chatWith(c2, "prankchest.delay.set").some((c) => durArg(c.message, "prankchest.delay.set", 0) === "10 s"));
        host.press(f, "prankchest.book.btn.delay");
        dp = await form(host);
        host.press(dp, "prankchest.delay.custom");
        let m = await form(host);
        check("V4 Custom… is a real custom form with one text field prefilled «10»", m?.kind === "modal" && m.fields?.length === 1 && m.fields[0].type === "input" && m.fields[0].def === "10", m?.fields);
        host.answer(m, ["1,5"]);
        f = await form(host);
        st = await hook("settings");
        check("V4 «1,5» → 1.5 s", st.settings.delay === 30, st.settings);
        host.press(f, "prankchest.book.btn.delay");
        dp = await form(host);
        host.press(dp, "prankchest.delay.custom");
        m = await form(host);
        host.answer(m, ["abc"]);
        m = await form(host);
        check("V4 «abc» → the same form with the error, «abc» kept", m?.kind === "modal" && hasKey(m.fields?.[0]?.label, "prankchest.delay.error.format") && m.fields[0].def === "abc", m?.fields);
        host.answer(m, ["1:30"]);
        f = await form(host);
        st = await hook("settings");
        check("V4 «1:30» → 1 min 30 s", st.settings.delay === 1800, st.settings);
        host.press(f, "prankchest.book.btn.delay");
        dp = await form(host);
        host.answer(dp, 2);
        f = await form(host);
        host.answer(f, "close");
        check("V4 back to 50 s", (await hook("settings")).settings.delay === 1000);

        // ── V5 ──────────────────────────────────────────────────────────────
        T("bot V5: the sound as broadcast, and Reset");
        await hook("settings", { set: { delay: 200 } });
        await hook("chest", { x: 86, z: Z, kind: "prank" });
        await hook("tp", { name: host.name, x: 86, z: Z - 2 });
        let s0 = host.sounds.length;
        await hook("chest", { x: 86, z: Z, kind: "prank", settle: 5, items: [[0, "minecraft:diamond", 1]] });
        await sleep(13000);
        const breakSounds = (from) => host.sounds.slice(from).filter((s) => s.kind === "play_sound" && s.name === "random.break" && s.x === 86.5 && s.z === Z + 0.5);
        check("V5 by default no item-break sound reaches the client", breakSounds(s0).length === 0, host.sounds.slice(s0).map((s) => [s.kind, s.name]));
        await hook("open", { name: host.name, page: "settings" });
        f = await form(host);
        host.press(f, "prankchest.settings.btn.sound_off");
        f = await form(host);
        check("V5 «Звук ломания: выкл» → «вкл» (the page as the client gets it)", hasKey(f?.buttons?.[1]?.text, "prankchest.settings.btn.sound_on") && (await hook("settings")).settings.sound === true, f?.buttons?.[1]);
        host.answer(f, "close");
        s0 = host.sounds.length;
        await hook("chest", { x: 86, z: Z, kind: "prank", settle: 5, items: [[1, "minecraft:diamond", 1]] });
        await sleep(13000);
        const snd = (await hook("stats")).lastSound;
        check("V5 the next downgrade: the client hears the item-break sound at that chest", breakSounds(s0).length >= 1 && snd?.id === "random.break",
            { sounds: host.sounds.slice(s0).map((s) => [s.kind, s.name, s.x, s.y, s.z]), lastSound: snd });
        await hook("open", { name: host.name, page: "settings" });
        f = await form(host);
        host.press(f, "prankchest.settings.btn.reset");
        let msg = await form(host);
        check("V5 Reset asks: a message form «Отмена» / «Сбросить»", msg?.kind === "message" && hasKey(msg.b1, "prankchest.settings.reset.no") && hasKey(msg.b2, "prankchest.settings.reset.yes"), msg);
        host.answer(msg, 0); // «Отмена»
        f = await form(host);
        check("V5 «Отмена» changes nothing", (await hook("settings")).settings.sound === true);
        host.press(f, "prankchest.settings.btn.reset");
        msg = await form(host);
        host.answer(msg, 1); // «Сбросить»
        f = await form(host);
        st = await hook("settings");
        check("V5 «Сбросить» → 50 s, sound off", st.settings.delay === 1000 && st.settings.sound === false, st.settings);
        host.answer(f, "close");

        // ── V6 ──────────────────────────────────────────────────────────────
        T("bot V6: tapping chests with the book (real item use on a block)");
        await hook("chest", { x: 82, z: Z, kind: "prank", items: [[0, "minecraft:diamond", 5]] });
        await hook("chest", { x: 78, z: Z, kind: "normal" });
        for (const [x, key, what] of [[82, "prankchest.inspect.prank", "a P-chest"], [78, "prankchest.inspect.normal", "a normal chest"]]) {
            await hook("tp", { name: host.name, x, z: Z - 2 });
            await sleep(500);
            const c0b = host.containers.length;
            const ok = (await selectSlot(host, (await hook("player", { name: host.name })).bookSlot)) && (await useItemOn(host, { x, y: Y, z: Z }, 2));
            const p = ok ? await form(host, 5000) : undefined;
            check(`V6 operator taps ${what} with the book → the chest check «${what}»`, titled(p, "prankchest.inspect.title") && hasKey(p.body, key), { ok, title: p?.title, body: p?.body });
            check(`V6 …and the chest doesn't open for the operator (${what})`, host.containers.length === c0b, host.containers.slice(c0b));
            if (p) host.answer(p, "close");
            await sleep(700);
        }

        // ── V7 ──────────────────────────────────────────────────────────────
        T("bot V7: commands typed by a real player, cheats OFF");
        let r = await host.cmd("/time set 1000");
        check("V7 control: cheats really are off (/time set → commands.generic.disabled)", !r.ok && r.ids.includes("commands.generic.disabled"), r);
        const c3 = host.chat.length;
        // our commands answer a player in translated chat, not in command_output: judge them by their effect
        const ran = (x) => !x.ids.some((id) => /error|disabled/.test(id));
        r = await host.cmd("/prankchest:delay 30", 1500);
        await sleep(300);
        check("V7 operator: /prankchest:delay 30 works without cheats", ran(r) && (await hook("settings")).settings.delay === 600, r);
        check("V7 …and says «Задержка: 30 с»", host.chatWith(c3, "prankchest.delay.set").some((c) => durArg(c.message, "prankchest.delay.set", 0) === "30 s"));
        r = await host.cmd("/prankchest:delay 2 m", 1500);
        check("V7 /prankchest:delay 2 m", ran(r) && (await hook("settings")).settings.delay === 2400, r);
        const c3b = host.chat.length;
        r = await host.cmd("/prankchest:sound on", 1500);
        check("V7 /prankchest:sound on", ran(r) && (await hook("settings")).settings.sound === true, r);
        r = await host.cmd("/prankchest:sound off", 1500);
        check("V7 /prankchest:sound off", ran(r) && (await hook("settings")).settings.sound === false, r);
        check("V7 …each answered in chat («Звук включён», «Звук выключен»)", host.chatWith(c3b, "prankchest.settings.sound.on").length === 1 &&
            host.chatWith(c3b, "prankchest.settings.sound.off").length === 1);
        r = await host.cmd("/prankchest:status");
        check("V7 /prankchest:status answers in the command output", r.ok && r.ids.some((t) => t.includes("delay 2400 ticks (2 min)")), r.ids);
        r = await host.cmd("/prankchest:settings", 1500);
        f = await form(host);
        check("V7 /prankchest:settings opens the settings form", ran(r) && titled(f, "prankchest.settings.title"), f?.title);
        if (f) host.answer(f, "close");
        const c5 = guest.chat.length;
        r = await host.cmd(`/prankchest:book ${guest.name}`, 1500);
        await sleep(500);
        g = await hook("player", { name: guest.name });
        check("V7 /prankchest:book BotGuest gives the Member a book (and tells the guest)", ran(r) && g.books === 1 && guest.chatWith(c5, "prankchest.book.got").length === 1, { r, g });
        r = await host.cmd("/prankchest:delay 50", 1500);
        check("V7 /prankchest:delay 50", ran(r) && (await hook("settings")).settings.delay === 1000, r);

        // ── V8 ──────────────────────────────────────────────────────────────
        T("bot V8: a Member, as a real client");
        const prank = (guest.commands ?? []).filter((c) => c.name.startsWith("prankchest:"));
        check("V8 the /prankchest: commands need operator rights (gamedirectors) — a Member's client doesn't list them", prank.length === 6 &&
            prank.every((c) => c.permission_level === "gamedirectors") && guest.abilities?.cmd === "normal",
            { commands: prank.map((c) => [c.name, c.permission_level]), abilities: guest.abilities });
        for (const c of ["/prankchest:delay 5", "/prankchest:sound on", "/prankchest:settings", "/prankchest:status", "/prankchest:scan", "/prankchest:book"]) {
            r = await guest.cmd(c);
            check(`V8 the engine refuses a Member's ${c.split(" ")[0]}`, !r.ok && r.ids.includes("commands.generic.error.permissions"), r.ids);
        }
        check("V8 …nothing changed and no form came", (await hook("settings")).settings.delay === 1000 && (await guest.noForm(800)));
        await hook("tp", { name: guest.name, x: 82, z: Z - 2 });
        await sleep(500);
        let used = (await selectSlot(guest, (await hook("player", { name: guest.name })).bookSlot)) && (await useItem(guest));
        f = used ? await form(guest, 5000) : undefined;
        check("V8 a Member opens the book from the hand", used && !!f, { used });
        if (!f) { await hook("open", { name: guest.name, page: "main" }); f = await form(guest); } // so that the rest is tried all the same
        check("V8 a Member's book: the three chests and the tips, no counters", buttonsAre(f, MAIN) && !hasKey(f.body, "prankchest.book.count"), f?.buttons);
        guest.press(f, "P-Chomper");
        f = await form(guest);
        check("V8 the P-Chomper's page for a Member: the rules without the switch", titled(f, "P-Chomper") && reads(f, BITE_PAGE.slice(0, -1)) && buttonsAre(f, ["prankchest.book.btn.back"]), f);
        guest.press(f, "prankchest.book.btn.back");
        f = await form(guest);
        guest.press(f, "P-Chest");
        f = await form(guest);
        check("V8 the P-Chest's page for a Member: only the 3 rule chapters, no counters", buttonsAre(f, WORSE) && !hasKey(f.body, "prankchest.book.stats"), f?.buttons);
        guest.press(f, "prankchest.book.btn.how");
        const h1 = await form(guest);
        guest.press(h1, "prankchest.book.btn.next");
        const h2 = await form(guest);
        check("V8 How it works p.2 for a Member doesn't name the delay", hasKey(h2?.body, "prankchest.how.2.worse_any") && !hasKey(h2?.body, "prankchest.how.2.worse"));
        guest.answer(h2, "close");
        await sleep(700);
        const c4 = guest.containers.length;
        used = await useItemOn(guest, { x: 82, y: Y, z: Z }, 2);
        await sleep(1500);
        check("V8 a Member tapping a P-chest with the book: the chest just opens, no check", used && guest.containers.length > c4 && (await guest.noForm(800)), { used, containers: guest.containers.slice(c4) });
        await hook("open", { name: guest.name, page: "settings" });
        check("V8 the settings form refuses a Member even when asked directly", await guest.noForm(1500));

        // ── V9 ──────────────────────────────────────────────────────────────
        T("bot V9: placing P-chests from a real client, down to the last one");
        await hook("give", { name: host.name, slot: 2, item: PCHEST, n: 2, select: 2 });
        await sleep(500);
        const before = (await hook("stats")).stats;
        const at = [[70, Z], [74, Z]];
        for (const [x, z] of at) {
            await hook("tp", { name: host.name, x, z: z - 2 });
            await sleep(500);
            await selectSlot(host, 2);
            const placedOk = await useItemOn(host, { x, y: FLOOR, z }, 1); // top face of the floor
            await sleep(1200);
            const b = await hook("block", { x, z });
            check(`V9 a real client places a P-chest at ${x},${z} → a registered chest`, placedOk && b.type === "minecraft:chest" && b.registered, b);
        }
        const after = (await hook("stats")).stats;
        check("V9 both through the placement marker (playerInteractWithBlock), the 2nd was the last item", after.placed - before.placed === 2 &&
            after.placedByHeldItem === before.placedByHeldItem && after.placedByLastItem === before.placedByLastItem && after.interact - before.interact >= 2,
            { placed: after.placed - before.placed, held: after.placedByHeldItem - before.placedByHeldItem, last: after.placedByLastItem - before.placedByLastItem });
        await hook("tp", { name: host.name, x: 72, z: Z - 3 });
        r = await host.cmd("/prankchest:scan 6");
        check("V9 /prankchest:scan (typed) lists both as PRANK", r.ok && r.ids.some((t) => t.includes(`chest 70,${Y},${Z} PRANK`) && t.includes(`chest 74,${Y},${Z} PRANK`)), r.ids);
        await hook("clear", { at: [[70, Z], [74, Z], [78, Z], [82, Z], [86, Z], [90, Z]] });

        // ── V10 ─────────────────────────────────────────────────────────────
        T("bot V10: vanilla /give feedback names the P-Chest");
        // A dedicated server fills item names into command feedback from its own English table, which has no
        // add-on keys: retail 1.26.70.3 showed «Вы получили prankchest.item.prank_chest * 1» (and «… Chest * 1»
        // for a vanilla chest); the console said "Gave prankchest.item.prank_chest * 1 to …". The display name is
        // a lang key that reads as the English name, so the server prints "P-Chest" while clients still translate
        // the item itself. (The P-Book can't be given with /give at all: item format < 1.21.120 + menu_category
        // none = "Syntax error", MCPE-177866 — the add-on gives it.)
        // `expect` matches the item's name in this receipt only, so a late receipt of the previous give can't count
        const receipt = async (id, expect) => {
            const from = guest.chat.length, logFrom = serverLog.lines.length;
            consoleCmd(`give ${guest.name} ${id} 1`);
            // the client gets it as rawtext JSON (BDS 1.26.13.1): {"translate":"commands.give.successRecipient",
            // "with":{"rawtext":[{"text":"P-Chest"},{"text":"1"}]}} — the item name is plain text the server filled in
            const KEY = "commands.give.successRecipient";
            const name = (c) => (typeof c.message === "object" ? argOf(c.message, KEY, 0) : String(c.parameters?.[0] ?? ""));
            let got = [], gave;
            for (let i = 0; i < 150 && (!got.length || !gave); i++) { // up to 15 s, like the other log waits
                await sleep(100);
                got = guest.chat.slice(from).filter((c) => (hasKey(c.message, KEY) || String(c.message).includes(KEY)) && expect.test(name(c)));
                gave = serverLog.lines.slice(logFrom).find((l) => new RegExp(`Gave (${expect.source}) \\* 1 to ${guest.name}`).test(l));
            }
            const chat = guest.chat.slice(from).map((c) => ({ type: c.type, message: c.message, parameters: (c.parameters ?? []).map(String) }));
            return { client: got.map(name), console: gave?.replace(/^.*INFO\] /, "").trim(), chat };
        };
        info("V10 a vanilla chest for comparison (the server names it in English)", await receipt("minecraft:chest", /Chest/));
        const pr = await receipt(PCHEST, /P-Chest|prankchest\.\S+/);
        check("V10 the console's receipt: \"Gave P-Chest * 1 to …\"", /^Gave P-Chest \* 1 to /.test(pr.console ?? ""), pr);
        check("V10 the receipt the client gets names it \"P-Chest\", no raw lang key", pr.client.includes("P-Chest") && !pr.client.some((x) => /prankchest\./.test(x)), pr);
        for (const id of [PCHEST, "minecraft:chest"]) consoleCmd(`clear ${guest.name} ${id}`);

        T("bot V14: the Creative button from a Member and an operator");
        for (const bot of [guest, host]) {
            await hook("mode", { name: bot.name, mode: "Creative" });
            await hook("give", { name: bot.name, clear: true, item: BOOK, select: 0 });
            await sleep(450);
            for (const [kind, title, item] of [["bite", "P-Chomper", "prankchest:biting_chest"],
                ["shuffle", "P-Shuffler", "prankchest:shuffle_chest"], ["worse", "P-Chest", PCHEST]]) {
                await hook("open", { name: bot.name, page: "main" });
                const main = await form(bot);
                bot.press(main, title);
                const page = await form(bot), key = "prankchest.book.take." + kind;
                const first = hasKey(page?.buttons?.[0]?.text, key);
                if (first) bot.press(page, key);
                else if (page) bot.answer(page, "close");
                await sleep(450);
                const state = await hook("player", { name: bot.name, countItem: item });
                check(`V14 ${bot.name} takes one ${title} with the first action`, first &&
                    hasKey(main?.body, "prankchest.book.three") && hasKey(main?.body, "prankchest.book.pick") && state.count === 1 && state.books === 1 &&
                    state.hotbar[0] === BOOK + "*1" && (bot === host || !hasKey(page?.buttons?.[1]?.text, "prankchest.settings.btn.on")),
                    { first, count: state.count, hotbar: state.hotbar });
                check(`V14 …it is in the hand of ${bot.name}, for the server and on the player's screen`, state.hotbar[state.selected] === `${item}*1` && bot.selected === state.selected,
                    { server: state.selected, client: bot.selected, hotbar: state.hotbar });
                await hook("give", { name: bot.name, select: 0 }); // the book again
            }
            await hook("mode", { name: bot.name, mode: "Survival" });
        }
    } catch (e) {
        check("no exception", false, `${e}\n${e?.stack ?? ""}`);
    } finally {
        host.close();
        guest.close();
        await sleep(500);
        serverLog.stop();
        const failed = results.filter((x) => !x.pass);
        out({ done: true, phase: "bots", passed: results.length - failed.length, failed: failed.length, failures: failed.map((x) => `${x.test} :: ${x.check}`) });
        process.exit(0);
    }
}
main();

// Test only: shows one finished page (pages.js, made by ../../pages.mjs) to everybody on
//   scriptevent pages:show <number>      and closes it on   scriptevent pages:close
import { world, system } from "@minecraft/server";
import { ActionFormData, ModalFormData, MessageFormData, uiManager } from "@minecraft/server-ui";
import { PAGES } from "./pages.js";

function form(page) {
    if (page.kind === "message") return new MessageFormData().title(page.title).body(page.body).button1(page.b1).button2(page.b2);
    if (page.kind === "modal") {
        const f = new ModalFormData().title(page.title);
        for (const [label, hint, def] of page.fields) f.textField(label, hint, def === undefined ? undefined : { defaultValue: String(def) });
        return f;
    }
    const f = new ActionFormData().title(page.title).body(page.body);
    for (const [text, icon] of page.buttons) f.button(text, icon);
    return f;
}

system.afterEvents.scriptEventReceive.subscribe((ev) => {
    if (ev.id !== "pages:show" && ev.id !== "pages:close") return;
    const page = ev.id === "pages:show" ? PAGES[Number(ev.message)] : undefined;
    for (const player of world.getAllPlayers()) {
        uiManager.closeAllForms(player);
        if (page) system.runTimeout(() => { form(page).show(player).catch((e) => console.warn(`PAGES failed ${e}`)); }, 3);
    }
});
world.afterEvents.worldLoad.subscribe(() => console.warn(`PAGES ready: ${PAGES.length}`));

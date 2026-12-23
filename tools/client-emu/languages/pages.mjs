#!/usr/bin/env node
// Every different page the scripted players saw (tests/e2e/run.sh), as finished text in every language, for the
// viewer pack next to this file:
//   node tools/client-emu/languages/pages.mjs <e2e log> <vanilla texts dir> [lang,lang…]
//   e.g. tests/e2e/.build/e2e-1.26.71.1.log tests/e2e/.data-1.26.71.1/resource_packs/vanilla/texts
// The player's game stays in one language: the texts come from the lang files of the add-on and of the game.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const TEXTS = join(HERE, "../../../src/resource_pack/texts");
const [log, vanilla, only] = process.argv.slice(2);
if (!log || !vanilla) {
    console.error("usage: pages.mjs <e2e log> <vanilla texts dir> [lang,lang…]");
    process.exit(2);
}

function readLang(path) {
    const out = new Map();
    if (!existsSync(path)) return out;
    for (const raw of readFileSync(path, "utf8").replace(/^\ufeff/, "").split(/\r?\n/)) {
        const i = raw.indexOf("=");
        if (i <= 0 || raw.startsWith("##")) continue;
        const comment = raw.indexOf("\t#", i);
        out.set(raw.slice(0, i), raw.slice(i + 1, comment < 0 ? undefined : comment).trimEnd());
    }
    return out;
}

/** The lang keys of a message: two pages with the same keys are the same page. */
const keys = (m) => (m === undefined || m === null || typeof m === "string" ? ""
    : (m.translate ?? "") + (m.rawtext ?? []).map(keys).join("") + (m.with?.rawtext ?? []).map(keys).join(""));

const seen = new Set(), pages = [];
for (const line of readFileSync(log, "utf8").split("\n")) {
    const m = /PRANK_E2E (\{.*"form".*\})\s*$/.exec(line);
    if (!m) continue;
    const f = JSON.parse(m[1]).form;
    const signature = [f.kind, keys(f.title), keys(f.body), ...(f.buttons ?? []).map((b) => keys(b.text)), f.b1 && keys(f.b1)].join("|");
    if (!seen.has(signature)) pages.push(f);
    seen.add(signature);
}

const result = [], missing = new Set();
const langs = only ? only.split(",") : JSON.parse(readFileSync(join(TEXTS, "languages.json"), "utf8"));
for (const lang of langs) {
    const texts = new Map([...readLang(join(vanilla, `${lang}.lang`)), ...readLang(join(TEXTS, `${lang}.lang`))]);
    const render = (m) => {
        if (m === undefined || m === null) return "";
        if (typeof m === "string") return m;
        if (m.text !== undefined) return m.text;
        if (m.translate === undefined) return (m.rawtext ?? []).map(render).join("");
        const args = Array.isArray(m.with) ? m.with.map(String) : (m.with?.rawtext ?? []).map(render);
        if (!texts.has(m.translate)) missing.add(`${lang}: ${m.translate}`);
        let n = 0;
        return (texts.get(m.translate) ?? m.translate).replace(/%%|%s/g, (a) => (a === "%%" ? "%" : args[n++] ?? ""));
    };
    pages.forEach((f, i) => result.push({
        lang, id: `${String(i).padStart(2, "0")}-${keys(f.title).split(".")[1] ?? "page"}`, kind: f.kind,
        title: render(f.title), body: render(f.body), b1: render(f.b1), b2: render(f.b2),
        buttons: (f.buttons ?? []).map((b) => [render(b.text), b.icon]),
        fields: (f.fields ?? []).map((x) => [render(x.label), render(x.placeholder), x.def]),
    }));
}
if (!pages.length) { // such as the log of a run that has just begun: the pages made before stay
    console.error("no pages in this log");
    process.exit(1);
}
writeFileSync(join(HERE, "viewer/scripts/pages.js"), `export const PAGES = ${JSON.stringify(result)};\n`);
pages.forEach((f, i) => console.log(String(i).padStart(2, "0"), f.kind, keys(f.title), `${(f.buttons ?? []).length} buttons`));
console.log(`${pages.length} pages x ${langs.length} languages`);
if (missing.size) {
    console.error(`no text for ${[...missing].slice(0, 10).join(", ")}`);
    process.exit(1);
}

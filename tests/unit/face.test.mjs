// The picture over a chest (entity prankchest:face): do its files fit together, and does the resource pack leave the game's own
// pictures alone? What it looks like is seen in the game only.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { ICON } from "../../src/behavior_pack/scripts/guide_content.js";
import { RULES } from "../../src/behavior_pack/scripts/habits.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const BP = join(ROOT, "src/behavior_pack"), RP = join(ROOT, "src/resource_pack");
const json = (...path) => JSON.parse(readFileSync(join(...path), "utf8"));
const filesIn = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && f.name !== ".DS_Store").map((f) => join(f.parentPath, f.name).slice(dir.length + 1)).sort();
/** What a PNG of our own scripts holds, unpacked: the packed bytes differ from one zlib to the next. */
function pixels(path) {
    const b = readFileSync(path), data = [];
    for (let i = 8; i < b.length; i += 12 + b.readUInt32BE(i)) if (b.toString("latin1", i + 4, i + 8) === "IDAT") data.push(b.subarray(i + 8, i + 8 + b.readUInt32BE(i)));
    return inflateSync(Buffer.concat(data));
}
const scripts = () => filesIn(join(BP, "scripts")).map((f) => readFileSync(join(BP, "scripts", f), "utf8")).join("\n");

const entity = json(BP, "entities/face.json")["minecraft:entity"];
const client = json(RP, "entity/prankchest_face.entity.json")["minecraft:client_entity"].description;
const models = json(RP, "models/entity/prankchest_face.geo.json")["minecraft:geometry"];
const animations = json(RP, "animations/prankchest_face.animation.json").animations;
const states = json(RP, "animation_controllers/prankchest_face.animation_controllers.json").animation_controllers["controller.animation.prankchest.acts"];
const renderers = json(RP, "render_controllers/prankchest_face.render_controllers.json").render_controllers;
const acts = entity.description.properties["prankchest:act"].values;

test("the resource pack changes nothing of the game: every file and every name in it is our own", () => {
    const ours = filesIn(RP).filter((f) => f !== "manifest.json" && f !== "pack_icon.png" && !f.startsWith("texts/"));
    for (const f of ours) assert.match(f, /prankchest/, "the game may have a file at this path");
    const names = [client.identifier, ...models.map((m) => m.description.identifier), ...Object.keys(animations), ...Object.keys(renderers), "controller.animation.prankchest.acts"];
    for (const n of names) assert.match(n, /prankchest[.:]/);
});

test("both packs say that they are an add-on", () => {
    // Or the game takes ours for a texture pack that doesn't know Vibrant Visuals, and nobody can have them in a world with it
    // (Minecraft's help pages and the wiki; not seen by us).
    for (const pack of [BP, RP]) assert.equal(json(pack, "manifest.json").metadata.product_type, "addon");
});

test("our chests look like any other chest: no icon of their own", () => {
    for (const f of ["prank_chest", "biting_chest", "shuffle_chest"]) {
        assert.equal(json(BP, `items/${f}.json`)["minecraft:item"].components["minecraft:icon"], undefined, f);
    }
});

test("model, textures and animations are what the scripts in tools/face write", (t) => {
    if (spawnSync("python3", ["--version"]).status !== 0) return t.skip("no python3 here");
    const dir = mkdtempSync(join(tmpdir(), "face-"));
    try {
        for (const script of ["make_face.py", "make_icons.py"]) execFileSync("python3", [join(ROOT, "tools/face", script), dir]);
        const made = filesIn(dir);
        assert.equal(made.length, 5);
        assert.deepEqual(filesIn(RP).filter((f) => f.startsWith("textures/")), made.filter((f) => f.startsWith("textures/")));
        for (const f of made) {
            if (f.endsWith(".png")) assert.ok(pixels(join(dir, f)).equals(pixels(join(RP, f))), f);
            else assert.equal(readFileSync(join(dir, f), "utf8"), readFileSync(join(RP, f), "utf8"), f);
        }
    } finally {
        rmSync(dir, { recursive: true });
    }
});

test("the icons of our own that the P-Book names are in the resource pack", () => {
    const named = [...scripts().matchAll(/"(textures\/prankchest\/\w+)"/g)].map((m) => `${m[1]}.png`);
    assert.deepEqual(named.sort(), filesIn(RP).filter((f) => f.startsWith("textures/") && !f.endsWith("/face.png")));
});

test("the sound switch: on has the blue waves, off is crossed out in red", () => {
    const has = (icon, colour) => { // 16x16, four bytes a pixel, one byte in front of every row
        const data = pixels(join(RP, `${icon}.png`));
        assert.equal(data.length, 16 * 65);
        return data.some((_, i) => i % 65 % 4 === 1 && data.toString("hex", i, i + 4) === colour);
    };
    const WAVE = "5cc8ffff", STROKE = "ff4a3eff"; // make_icons.py
    assert.deepEqual([has(ICON.soundOn, WAVE), has(ICON.soundOn, STROKE)], [true, false]);
    assert.deepEqual([has(ICON.soundOff, WAVE), has(ICON.soundOff, STROKE)], [false, true]);
});

test("everything the picture is to do is drawn, and it gets from any act to any other", () => {
    assert.equal(client.identifier, entity.description.identifier);
    assert.deepEqual(Object.keys(states.states).sort(), [...acts].sort());
    assert.equal(states.initial_state, "none");
    for (const [name, state] of Object.entries(states.states)) {
        assert.deepEqual(state.transitions.flatMap(Object.entries).sort(), acts.filter((a) => a !== name).map((a) => [a, `query.property('prankchest:act') == '${a}'`]).sort(), name);
        for (const a of state.animations) assert.ok(animations[client.animations[a]], `${name}: ${a}`);
    }
    const asked = [...scripts().matchAll(/faces\.start\(\w+, "(\w+)"/g)].map((m) => m[1]);
    assert.deepEqual([...new Set(asked)].sort(), ["bite", "chew", "lick", "peek", "shut"]);
    for (const a of asked) assert.ok(acts.includes(a), a);
});

test("animations move bones that are there, and the wide chest has the same ones", () => {
    const bones = Object.fromEntries(models.map((m) => [m.description.identifier.split(".").pop(), m.bones.map((b) => b.name)]));
    assert.deepEqual(bones.box, bones.box_wide);
    assert.deepEqual(bones.face, bones.face_wide);
    const all = new Set([...bones.box, ...bones.face]);
    for (const [name, a] of Object.entries(animations)) for (const b of Object.keys(a.bones)) assert.ok(all.has(b), `${name}: ${b}`);
    for (const r of Object.values(renderers)) for (const part of [...r.part_visibility, ...r.materials]) {
        for (const b of Object.keys(part)) assert.ok([...all].some((n) => new RegExp(`^${b.replaceAll("*", ".*")}$`).test(n)), b);
    }
});

test("the jaws snap when the scripts say so, and the show ends with the picture's", () => {
    const { bones, animation_length: long } = animations["animation.prankchest.bite"], lid = Object.entries(bones.lid.rotation).map(([s, v]) => [Math.round(Number(s) * 20), v[0]]);
    const n = lid.findIndex(([tick, v]) => tick === RULES.snap && v === 0);
    assert.ok(n > 0 && lid[n - 1][1] < -60, `wide open, and shut on tick ${RULES.snap}: ${JSON.stringify(lid)}`);
    assert.equal(Math.round(long * 20), RULES.show);
});

test("nothing gets smaller than the chest under it: the real one never looks through", () => {
    for (const [name, a] of Object.entries(animations)) {
        const scale = a.bones.body?.scale;
        for (const v of scale ? Object.values(scale).flat() : []) assert.ok(v >= 1, `${name}: ${v}`);
    }
});

test("it is only a picture: nobody can hit, push or save it, and it goes away by itself", () => {
    const c = entity.components;
    assert.ok(c["minecraft:transient"]);
    assert.deepEqual(c["minecraft:collision_box"], { width: 0, height: 0 });
    assert.deepEqual(c["minecraft:physics"], { has_gravity: false, has_collision: false });
    assert.deepEqual(c["minecraft:damage_sensor"].triggers, [{ cause: "all", deals_damage: "no" }]);
    assert.ok(c["minecraft:timer"].time <= 20 && entity.events[c["minecraft:timer"].time_down_event.event]);
    assert.equal(entity.description.is_spawnable, false, "no spawn egg in the creative inventory");
    assert.equal(entity.description.is_summonable, true, "or the script couldn't make one");
    // read by every game version from 1.21.100 on; from 1.26.10 on the format would mean something else
    assert.equal(json(BP, "entities/face.json").format_version, "1.21.40");
});

test("the sounds and particles we play are in every game version from 1.21.100 on, and none of them is a loop or a fright", () => {
    const known = [
        "random.chestopen", "random.chestclosed", "random.eat", "random.burp", "random.wood_click", "random.break", "mob.evocation_fangs.attack", "mob.slime.small", "hit.honey_block", "item.book.page_turn", "game.player.hurt",
        "minecraft:evocation_fang_particle", "minecraft:heart_particle", "minecraft:dust_plume",
    ];
    const used = [...scripts().matchAll(/(?:\.sound|\.spark|playSound|spawnParticle)\(\s*"([^"]+)"|\[\d+, "([a-z_]+\.[a-z_.]+)"/g)].map((m) => m[1] ?? m[2]);
    assert.ok(used.length > 10, "the pattern finds them");
    for (const id of used) assert.ok(known.includes(id), id);
});

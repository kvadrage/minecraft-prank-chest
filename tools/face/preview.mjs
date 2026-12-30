// Offline look at the chest's face: draws the model with a small software renderer, so shapes, teeth and timing can be
// judged on the Mac before the real game shows them. The game has the last word (materials, light, the order of axes).
//
//   node tools/face/preview.mjs OUT_DIR ANIMATION [from=0] [to=1.1] [step=0.05] [view=front|side|first] [w=480] [h=360] [wide=1]
//
// The wood's texture is the game's own: it is read from Mojang's public samples into memory and never saved.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync, inflateSync, crc32 } from "node:zlib";

const HERE = dirname(fileURLToPath(import.meta.url));
const RP = join(HERE, "../../src/resource_pack");
const [outDir, animName, ...rest] = process.argv.slice(2);
if (!outDir || !animName) throw new Error("usage: preview.mjs OUT_DIR ANIMATION [from=…] [to=…] [step=…] [view=…] [w=…] [h=…]");
const opt = { from: "0", to: "1.1", step: "0.05", view: "front", w: "480", h: "360", real: "1", wide: "0", ...Object.fromEntries(rest.map((a) => a.split("="))) };
const W = Number(opt.w), H = Number(opt.h);

// ── PNG ───────────────────────────────────────────────────────────────────────
function decodePng(b) {
    let i = 8, w = 0, h = 0, bd = 0, ct = 0, plte, trns;
    const idat = [];
    while (i < b.length) {
        const n = b.readUInt32BE(i), t = b.toString("latin1", i + 4, i + 8), d = b.subarray(i + 8, i + 8 + n);
        i += 12 + n;
        if (t === "IHDR") [w, h, bd, ct] = [d.readUInt32BE(0), d.readUInt32BE(4), d[8], d[9]];
        else if (t === "IDAT") idat.push(d);
        else if (t === "PLTE") plte = d;
        else if (t === "tRNS") trns = d;
    }
    const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct], raw = inflateSync(Buffer.concat(idat)), bpp = Math.max(1, (ch * bd) >> 3);
    const stride = (w * ch * bd + 7) >> 3, px = new Uint8Array(w * h * 4);
    let prev = new Uint8Array(stride), p = 0;
    for (let y = 0; y < h; y++) {
        const f = raw[p], line = new Uint8Array(raw.subarray(p + 1, p + 1 + stride));
        p += 1 + stride;
        for (let x = 0; x < stride; x++) {
            const a = x >= bpp ? line[x - bpp] : 0, up = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
            if (f === 1) line[x] += a;
            else if (f === 2) line[x] += up;
            else if (f === 3) line[x] += (a + up) >> 1;
            else if (f === 4) {
                const q = a + up - c, pa = Math.abs(q - a), pb = Math.abs(q - up), pc = Math.abs(q - c);
                line[x] += pa <= pb && pa <= pc ? a : pb <= pc ? up : c;
            }
        }
        for (let x = 0; x < w; x++) {
            let r, g, bl, al = 255;
            if (ct === 3) {
                const k = (line[(x * bd) >> 3] >> (8 - bd - ((x * bd) & 7))) & ((1 << bd) - 1);
                [r, g, bl] = plte.subarray(3 * k, 3 * k + 3);
                if (trns && k < trns.length) al = trns[k];
            } else {
                const o = line.subarray(x * ch, x * ch + ch);
                if (ch >= 3) [r, g, bl] = o;
                else r = g = bl = o[0];
                if (ch === 4) al = o[3];
                if (ch === 2) al = o[1];
            }
            px.set([r, g, bl, al], (y * w + x) * 4);
        }
        prev = line;
    }
    return { w, h, px };
}
function encodePng(w, h, rgb) {
    const raw = Buffer.alloc((w * 3 + 1) * h);
    for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1);
    const chunk = (t, d) => {
        const b = Buffer.alloc(12 + d.length);
        b.writeUInt32BE(d.length, 0);
        b.write(t, 4, "latin1");
        d.copy(b, 8);
        b.writeUInt32BE(crc32(b.subarray(4, 8 + d.length)), 8 + d.length);
        return b;
    };
    const head = Buffer.alloc(13);
    head.writeUInt32BE(w, 0);
    head.writeUInt32BE(h, 4);
    head.set([8, 2, 0, 0, 0], 8);
    return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), chunk("IHDR", head), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

// ── affine transforms (3x4) ───────────────────────────────────────────────────
const mul = (a, b) => {
    const o = new Array(12);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0);
    return o;
};
const at = (m, [x, y, z]) => [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]];
const move = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
const scaled = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0];
/** Bedrock: a positive x rotation lowers the front (-Z), like a head that looks down. */
const turn = ([x, y, z]) => {
    const [a, b, c] = [-x, -y, z].map((v) => (v * Math.PI) / 180);
    const rx = [1, 0, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, 0, Math.sin(a), Math.cos(a), 0];
    const ry = [Math.cos(b), 0, Math.sin(b), 0, 0, 1, 0, 0, -Math.sin(b), 0, Math.cos(b), 0];
    const rz = [Math.cos(c), -Math.sin(c), 0, 0, Math.sin(c), Math.cos(c), 0, 0, 0, 0, 1, 0];
    return mul(rz, mul(ry, rx));
};

// ── model + animation ─────────────────────────────────────────────────────────
const geo = JSON.parse(readFileSync(join(RP, "models/entity/prankchest_face.geo.json"), "utf8"))["minecraft:geometry"];
const anims = JSON.parse(readFileSync(join(RP, "animations/prankchest_face.animation.json"), "utf8")).animations;
const vec = (v) => (Array.isArray(v) ? v : [v, v, v]).map((x) => (typeof x === "number" ? x : 0)); // Molang: the game's job
function channel(track, t, dflt) {
    if (track === undefined) return dflt;
    if (typeof track === "number" || Array.isArray(track)) return vec(track);
    if (typeof track === "object" && !Object.keys(track).length) return dflt;
    const ks = Object.keys(track).map(Number).sort((a, b) => a - b), val = (k) => vec(track[Object.keys(track).find((s) => Number(s) === k)]);
    if (t <= ks[0]) return val(ks[0]);
    for (let i = 1; i < ks.length; i++) if (t <= ks[i]) {
        const f = (t - ks[i - 1]) / (ks[i] - ks[i - 1]), a = val(ks[i - 1]), b = val(ks[i]);
        return a.map((v, j) => v + (b[j] - v) * f);
    }
    return val(ks[ks.length - 1]);
}
function pose(bones, t) {
    const list = animName.split("+").map((n) => anims[`animation.prankchest.${n}`]);
    if (list.some((a) => !a)) throw new Error(`no animation ${animName}`);
    const m = new Map();
    for (const b of bones) {
        let pos = [0, 0, 0], rot = [0, 0, 0], sc = [1, 1, 1];
        for (const a of list) {
            const tt = a.loop === true && a.animation_length ? t % a.animation_length : t, tr = a.bones[b.name] ?? {};
            pos = pos.map((v, i) => v + channel(tr.position, tt, [0, 0, 0])[i]);
            rot = rot.map((v, i) => v + channel(tr.rotation, tt, [0, 0, 0])[i]);
            sc = sc.map((v, i) => v * channel(tr.scale, tt, [1, 1, 1])[i]);
        }
        const p = b.pivot;
        const local = mul(move(p[0] + pos[0], p[1] + pos[1], p[2] + pos[2]), mul(turn(rot), mul(scaled(...sc), move(-p[0], -p[1], -p[2]))));
        m.set(b.name, b.parent ? mul(m.get(b.parent), local) : local);
    }
    return m;
}
/** The six faces of a cube: four corners (texture's top left, top right, bottom right, bottom left), region, normal. */
function faces(c) {
    const f = c.inflate ?? 0, [x0, y0, z0] = c.origin.map((v) => v - f), [x1, y1, z1] = c.origin.map((v, i) => v + c.size[i] + f), [w, h, d] = c.size;
    // seen from the front (from -Z) the right-hand side is -X
    const corners = {
        north: [[x1, y1, z0], [x0, y1, z0], [x0, y0, z0], [x1, y0, z0]], south: [[x0, y1, z1], [x1, y1, z1], [x1, y0, z1], [x0, y0, z1]],
        east: [[x1, y1, z1], [x1, y1, z0], [x1, y0, z0], [x1, y0, z1]], west: [[x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [x0, y0, z0]],
        up: [[x1, y1, z1], [x0, y1, z1], [x0, y1, z0], [x1, y1, z0]], down: [[x1, y0, z0], [x0, y0, z0], [x0, y0, z1], [x1, y0, z1]],
    };
    const normal = { north: [0, 0, -1], south: [0, 0, 1], east: [1, 0, 0], west: [-1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] };
    const out = [];
    const u = c.uv;
    const box = Array.isArray(u) ? {
        up: [u[0] + d, u[1], w, d], down: [u[0] + d + w, u[1], w, d], east: [u[0], u[1] + d, d, h], north: [u[0] + d, u[1] + d, w, h],
        west: [u[0] + d + w, u[1] + d, d, h], south: [u[0] + 2 * d + w, u[1] + d, w, h],
    } : Object.fromEntries(Object.entries(u).map(([k, v]) => [k, [...v.uv, ...v.uv_size]]));
    for (const [k, r] of Object.entries(box)) if (r[2] && r[3]) out.push({ corners: corners[k], uv: r, normal: normal[k] });
    return out;
}

// ── drawing ───────────────────────────────────────────────────────────────────
const VIEWS = { // eye and target in pixels, field of view (vertical, degrees)
    front: { eye: [12, 26, -40], look: [0, 9, 0], fov: 38 },
    side: { eye: [-38, 20, -22], look: [0, 9, 0], fov: 38 },
    first: { eye: [2, 26, -30], look: [0, 8, 0], fov: 60 }, // a player two blocks away, eyes 1.62 high
    low: { eye: [6, 14, -36], look: [0, 9, 0], fov: 36 },
    straight: { eye: [0, 26, -34], look: [0, 9, 0], fov: 40 },
    back: { eye: [16, 24, 38], look: [0, 9, 0], fov: 38 },
    top: { eye: [4, 52, -12], look: [0, 9, 0], fov: 34 },
};
const view = VIEWS[opt.view];
if (opt.wide === "1") view.eye = view.eye.map((v) => v * 1.3);
const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => a.map((v) => v / Math.hypot(...a));
const fwd = unit(sub(view.look, view.eye)), right = unit(cross(fwd, [0, 1, 0])), up = cross(right, fwd), focal = H / 2 / Math.tan((view.fov * Math.PI) / 360);
const project = (p) => {
    const d = sub(p, view.eye), z = dot(d, fwd);
    return [W / 2 + (dot(d, right) * focal) / z, H / 2 - (dot(d, up) * focal) / z, 1 / z];
};
function quad(fb, zb, pts, uv, tex, light) {
    const P = pts.map(project);
    if (P.some((p) => p[2] <= 0)) return;
    const T = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (const tri of [[0, 1, 2], [0, 2, 3]]) {
        const [a, b, c] = tri.map((i) => P[i]), [ta, tb, tc] = tri.map((i) => T[i]);
        const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (Math.abs(area) < 1e-6) continue;
        const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
        const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
            const wa = ((b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x)) / area, wb = ((c[0] - x) * (a[1] - y) - (c[1] - y) * (a[0] - x)) / area, wc = 1 - wa - wb;
            if (wa < 0 || wb < 0 || wc < 0) continue;
            const iz = wa * a[2] + wb * b[2] + wc * c[2], i = y * W + x;
            if (iz <= zb[i]) continue;
            const s = (wa * a[2] * ta[0] + wb * b[2] * tb[0] + wc * c[2] * tc[0]) / iz, t = (wa * a[2] * ta[1] + wb * b[2] * tb[1] + wc * c[2] * tc[1]) / iz;
            const e = 1e-4, u = Math.floor(uv[0] + Math.min(1 - e, Math.max(e, s)) * uv[2]), v = Math.floor(uv[1] + Math.min(1 - e, Math.max(e, t)) * uv[3]);
            const k = (v * tex.w + u) * 4;
            if (tex.px[k + 3] < 128) continue;
            zb[i] = iz;
            fb[i * 3] = tex.px[k] * light;
            fb[i * 3 + 1] = tex.px[k + 1] * light;
            fb[i * 3 + 2] = tex.px[k + 2] * light;
        }
    }
}
const WIDE = opt.wide === "1", [BOX, INSIDE] = WIDE ? [geo[2], geo[3]] : [geo[0], geo[1]];
const wood = decodePng(Buffer.from(await (await fetch(`https://raw.githubusercontent.com/Mojang/bedrock-samples/main/resource_pack/textures/entity/chest/${WIDE ? "double_normal" : "normal"}.png`)).arrayBuffer()));
const face = decodePng(readFileSync(join(RP, "textures/prankchest/face.png")));
const plain = (r, g, b) => ({ w: 1, h: 1, px: new Uint8Array([r, g, b, 255]) });
const IDENTITY = move(0, 0, 0);
const LIGHT = (n) => (n[1] > 0.5 ? 1 : n[1] < -0.5 ? 0.55 : Math.abs(n[2]) > 0.5 ? 0.86 : 0.7);

function draw(t) {
    const fb = new Uint8ClampedArray(W * H * 3), zb = new Float64Array(W * H);
    for (let i = 0; i < W * H; i++) fb.set([124, 168, 214], i * 3);
    for (let i = -3; i < 3; i++) for (let j = -3; j < 3; j++) { // a plank floor and a wall behind
        const c = (i + j) & 1 ? [150, 120, 74] : [160, 129, 80];
        quad(fb, zb, [[i * 16 + 8, 0, j * 16 + 8], [i * 16 + 24, 0, j * 16 + 8], [i * 16 + 24, 0, j * 16 + 24], [i * 16 + 8, 0, j * 16 + 24]], [0, 0, 1, 1], plain(...c), 1);
    }
    const drawGeo = (g, tex, m) => {
        for (const b of g.bones) for (const c of b.cubes ?? []) for (const f of faces(c)) {
            quad(fb, zb, f.corners.map((p) => at(m ? m.get(b.name) : IDENTITY, p)), f.uv, tex, /eye|pupil/.test(b.name) ? 1 : LIGHT(f.normal));
        }
    };
    if (opt.real === "1") { // the real chest, always shut, under the picture (tinted green with real=green to find leaks)
        const real = structuredClone(BOX);
        for (const b of real.bones) for (const c of b.cubes ?? []) c.inflate = 0;
        drawGeo(real, wood, undefined);
    } else if (opt.real === "green") {
        const real = structuredClone(BOX);
        for (const b of real.bones) for (const c of b.cubes ?? []) { c.inflate = 0; c.uv = Object.fromEntries(["up", "down", "north", "south", "east", "west"].map((k) => [k, { uv: [0, 0], uv_size: [1, 1] }])); }
        drawGeo(real, plain(0, 255, 0), undefined);
    }
    drawGeo(BOX, wood, pose(BOX.bones, t));
    drawGeo(INSIDE, face, pose(INSIDE.bones, t));
    return fb;
}

mkdirSync(outDir, { recursive: true });
let n = 0, leaks = 0;
for (let t = Number(opt.from); t <= Number(opt.to) + 1e-9; t += Number(opt.step)) {
    const fb = draw(t);
    if (opt.real === "green") {
        let g = 0;
        for (let i = 0; i < W * H; i++) if (fb[i * 3 + 1] > 120 && fb[i * 3] < 20 && fb[i * 3 + 2] < 20) g++;
        if (g) console.log(`t=${t.toFixed(2)}: ${g} pixels of the real chest show`);
        leaks += g;
    }
    if (opt.real !== "green") writeFileSync(join(outDir, `${animName}-${opt.view}-${String(n++).padStart(3, "0")}.png`), encodePng(W, H, fb));
}
console.log(`${n} frames of ${animName} (${opt.view})${opt.real === "green" ? `, leaks: ${leaks} pixels` : ""}`);

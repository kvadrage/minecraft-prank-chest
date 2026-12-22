// What the shuffle chest draws with the things in it: a picture for every number of stacks. Pure, no Minecraft imports.
//
// Nothing is merged, split, added or taken: the same stacks only change places. A chest with up to half of its slots
// taken shows the picture in things, a fuller one shows it in holes.

export const WIDTH = 9;

// 27 slots (9 x 3). E = an eye (the two eyes get the same kind of thing if there is one), X = the rest of the picture.
const SMALL = {
    2: ["..E...E..", ".........", "........."],
    3: ["..E...E..", ".........", "....X...."],
    4: ["..E...E..", "....X....", "....X...."],
    5: ["...E.E...", ".........", "...XXX..."],
    6: ["...E.E...", "..X...X..", "...X.X..."],
    7: ["...E.E...", "..X...X..", "...XXX..."],
    8: ["..E...E..", ".X.....X.", "..XX.XX.."],
    9: ["..E...E..", ".X.....X.", "..XXXXX.."],
    10: ["..E...E..", ".X..X..X.", "..XXXXX.."],
    11: [".EE...EE.", ".X.....X.", "..XXXXX.."],
    12: [".EE...EE.", ".X..X..X.", "..XXXXX.."],
    13: [".X.X..X..", ".XXX.XXX.", ".X.X.X.X."], // HA
};

// 54 slots (9 x 6): put together from parts, plus a few well-known pictures
const EYES = {
    2: ["..E...E..", "........."], 4: ["..E...E..", "..E...E.."], 8: [".EE...EE.", ".EE...EE."],
};
const NOSE = { 0: ".........", 1: "....X...." };
const MOUTH = {
    1: [".........", "....X....", "........."],
    3: [".........", "...XXX...", "........."],
    5: [".........", "..X...X..", "...XXX..."],
    7: [".X.....X.", "..X...X..", "...XXX..."],
    12: [".XXXXXXX.", "..XXXXX..", "........."],
    14: [".XXXXXXX.", ".X.....X.", "..XXXXX.."],
    15: [".XXXXXXX.", "..XXXXX..", "...XXX..."],
    17: [".XXXXXXX.", ".XXXXXXX.", "...XXX..."],
};
const BIG = {
    17: ["..EE.EE..", "..EE.EE..", "....X....", "...XXX...", "...XXX...", "...X.X..."],       // a creeper
    24: ["..X...X..", ".XXX.XXX.", ".XXXXXXX.", "..XXXXX..", "...XXX...", "....X...."],       // a heart
    26: [".X.X..X..", ".XXX.XXX.", ".X.X.X.X.", ".X.X..X..", ".XXX.XXX.", ".X.X.X.X."],       // HA HA
};

function bigFace(n) {
    if (BIG[n]) return BIG[n];
    let best;
    for (const e of [2, 4, 8]) for (const nose of [0, 1]) for (const m of Object.keys(MOUTH).map(Number)) {
        if (e + nose + m !== n) continue;
        const score = Math.abs(m / (n - nose) - 0.62) + nose * 0.05; // a mouth a bit bigger than the eyes looks right
        if (!best || score < best.score) best = { score, rows: [...EYES[e], NOSE[nose], ...MOUTH[m]] };
    }
    return best?.rows;
}

const count = (rows) => rows.join("").replace(/\./g, "").length;
const cellsOf = (rows, mark) => [...rows.join("")].flatMap((c, i) => (mark(c) ? [i] : []));

/** Every other slot. */
const checkers = (size) => Array.from({ length: Math.ceil(size / 2) }, (_, i) => i * 2);
/** n slots: every other one from the top, or all but every other one. */
function stripes(n, size) {
    if (n <= size / 2) return Array.from({ length: n }, (_, i) => i * 2);
    const holes = new Set(Array.from({ length: size - n }, (_, i) => i * 2 + 1));
    return Array.from({ length: size }, (_, i) => i).filter((i) => !holes.has(i));
}

/**
 * Where `n` stacks go in a container of `size` slots: { eyes: slots that want the same kind, rest: the other slots }.
 * undefined = no picture for this number (almost empty or full): any order will do.
 */
export function picture(n, size) {
    if (size !== 27 && size !== 54) return undefined;
    const half = size / 2, faces = size === 27 ? (k) => SMALL[k] : bigFace;
    if (n === Math.ceil(half)) return { eyes: [], rest: checkers(size) };
    if (n < half) {
        const rows = faces(n);
        return rows && count(rows) === n ? { eyes: cellsOf(rows, (c) => c === "E"), rest: cellsOf(rows, (c) => c === "X") } : undefined;
    }
    const rows = faces(size - n);
    return rows && count(rows) === size - n ? { eyes: [], rest: cellsOf(rows, (c) => c === ".") } : undefined;
}

function shuffled(list, random) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

/**
 * The swaps that turn the chest into its picture. kinds[slot] = what lies there (any string) or undefined for an empty
 * slot. Returns [[slot, slot], …] to be done in this order; [] = nothing to move.
 *
 * `drawn` = false for somebody whose chest window isn't nine slots wide: the touch layout ("Pocket") has as many
 * columns as fit (six on a 2400x1080 phone, retail 26.71), and no picture survives that. There every second slot from the
 * top is taken (or free, in a chest more than half full): stripes in six or eight columns, a chessboard in nine. Never
 * "all at the bottom": of a double chest a phone shows the first 36 slots only, so it would look empty (seen in the game).
 */
export function rearrange(kinds, random = Math.random, drawn = true) {
    const size = kinds.length, full = kinds.flatMap((k, i) => (k === undefined ? [] : [i]));
    if (!full.length) return [];
    const target = new Array(size).fill(undefined); // target[slot] = the slot whose stack ends up here
    const pic = drawn ? picture(full.length, size) : { eyes: [], rest: stripes(full.length, size) };
    let left = shuffled(full, random);
    if (pic) {
        if (pic.eyes.length) {
            const byKind = new Map();
            for (const s of left) byKind.set(kinds[s], [...(byKind.get(kinds[s]) ?? []), s]);
            const pairs = shuffled([...byKind.values()].filter((l) => l.length >= pic.eyes.length), random);
            const eyes = (pairs[0] ?? left).slice(0, pic.eyes.length);
            pic.eyes.forEach((cell, i) => { target[cell] = eyes[i]; });
            left = left.filter((s) => !eyes.includes(s));
        }
        pic.rest.forEach((cell, i) => { target[cell] = left[i]; });
    } else {
        shuffled(kinds.map((_, i) => i), random).slice(0, full.length).forEach((cell, i) => { target[cell] = left[i]; });
    }
    const at = kinds.map((_, i) => i), where = kinds.map((_, i) => i); // at[slot] = whose stack lies there now, and back
    const swaps = [];
    for (let slot = 0; slot < size; slot++) {
        const want = target[slot];
        if (want === undefined || at[slot] === want) continue;
        const from = where[want], other = at[slot];
        swaps.push([from, slot]);
        [at[slot], at[from]] = [want, other];
        [where[want], where[other]] = [slot, from];
    }
    return swaps;
}

#!/usr/bin/env python3
"""Somebody lives in this chest: draws the model, the texture and the animations of the entity prankchest:face.

    python3 tools/face/make_face.py [folder]     # rewrites the files listed below, in src/resource_pack or in the folder

A unit test (tests/unit/face.test.mjs) runs it too: the files in src/ are what this script writes, nobody edits them by hand.

Writes:
  models/entity/prankchest_face.geo.json   geometry.prankchest.box   the wood: lid, base, latch (the game's own texture)
                                           geometry.prankchest.face  what is inside: mouth, teeth, tongue, eye (ours)
                                           …box_wide, …face_wide     the same for a double chest: same bones, same animations
  textures/prankchest/face.png             our texture, 128x64, drawn below pixel by pixel (the right half: the wide mouth)
  animations/prankchest_face.animation.json

The picture stands exactly over a real minecraft:chest and is a hair larger (INFLATE_WOOD), so the real chest can't be
seen through it. The closed real lid is hidden inside the mouth block. Rule for every animation: no part of the picture
may get smaller than the chest or leave its place so far that the real one shows (scales >= 1, small moves only).

Model space: pixels (16 = one block), the origin in the middle of the chest's floor, the front (latch) looks to -Z.
"""
import json
import math
import struct
import sys
import zlib
from pathlib import Path

RP = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[2] / "src/resource_pack"

INFLATE_WOOD = 0.2    # the wood stands this far outside the real chest …
INFLATE_MOUTH = 0.08  # … and the inside of the mouth between the two
PLANE = 7.14          # teeth and eye: between the mouth (7.08) and the wood (7.2)
GLOW = 3              # alpha of the eye's pixels: the lower, the brighter in the dark (0 = no pixel); retail 26.71

# ── colours ───────────────────────────────────────────────────────────────────
PALETTE = {
    ".": (0, 0, 0, 0),
    "k": (11, 4, 6), "d": (30, 9, 13), "m": (60, 17, 23), "r": (96, 29, 34), "R": (128, 43, 47),   # throat and gums
    "q": (134, 40, 50), "p": (176, 62, 71), "P": (205, 92, 97),                                       # tongue
    "w": (241, 234, 212), "W": (214, 203, 172), "e": (170, 153, 116),                                # teeth
    "y": (255, 240, 150), "g": (246, 201, 66), "G": (200, 143, 32),                                  # the gold tooth
    "1": (94, 6, 14), "2": (208, 22, 30), "3": (255, 84, 66), "4": (10, 2, 4), "5": (255, 238, 230),   # the eye
}


class Img:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.px = [[(0, 0, 0, 0)] * w for _ in range(h)]

    def put(self, x, y, c):
        assert 0 <= x < self.w and 0 <= y < self.h, (x, y)
        self.px[y][x] = c if len(c) == 4 else (*c, 255)

    def rows(self, x, y, rows, mirror=False):
        for j, row in enumerate(rows):
            for i, ch in enumerate(reversed(row) if mirror else row):
                self.put(x + i, y + j, PALETTE[ch])

    def pixels(self, x, y, rows):
        for j, row in enumerate(rows):
            for i, c in enumerate(row):
                self.put(x + i, y + j, c)

    def save(self, path):
        raw = b"".join(b"\x00" + bytes(v for p in row for v in p) for row in self.px)

        def chunk(tag, data):
            return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", self.w, self.h, 8, 6, 0, 0, 0))
        png += chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(png)


# ── our texture ───────────────────────────────────────────────────────────────
# the mouth, box UV at (0,0) for 14x5x14: up (14,0), down (28,0), sides in the row y 14..18
THROAT = [  # seen from above; the last row is the front edge
    "kkkkkkkkkkkkkk",
    "kkkkkkkkkkkkkk",
    "kkkkkkkkkkkkkk",
    "dkkkkkkkkkkkkk",
    "dkkkkkkkkkkkkd",
    "ddkkkkkkkkkkkd",
    "mdkkkkkkkkkkdd",
    "mddkkkkkkkkkdm",
    "mmddkkkkkkkddm",
    "rmmddkkkkkddmm",
    "rrmmdddddddmmr",
    "rrrmmmddddmmrr",
    "RrrrrmmmmmrrrR",
    "RRrrrrrrrrrrRR",
]
GUM_SIDE = [  # what the open slit shows: the dark
    "ddkkkkkkkkkkdd",
    "dkkkkkkkkkkkkd",
    "kkkkkkkkkkkkkk",
    "kkkkkkkkkkkkkk",
    "kkkkkkkkkkkkkk",
]
PALATE = [  # the underside of the lid; both ways round the same
    "RRRRRRRRRRRRRR",
    "RrrrrrrrrrrrrR",
    "RrmmmmmmmmmmrR",
    "RrddddddddddrR",
    "RrmmmmmmmmmmrR",
    "RrmmmmmmmmmmrR",
    "RrddddddddddrR",
    "RrmmmmmmmmmmrR",
    "RrmmmmmmmmmmrR",
    "RrddddddddddrR",
    "RrmmmmmmmmmmrR",
    "RrmmmmmmmmmmrR",
    "RrrrrrrrrrrrrR",
    "RRRRRRRRRRRRRR",
]
TEETH_LOW_FRONT = [  # stand on the base's edge
    "..w........w..",
    "..wW..y...wW..",
    ".wwW..gG..wwW.",
    ".wwWwWgGwWwwW.",
    ".wweweGGwewwe.",
]
TEETH_LOW_SIDE = [  # the left end is the front
    ".w..........",
    ".wW.........",
    "wwW.w...w...",
    "wwWwwW.wwWw.",
    "wwewwewwewwe",
]
TEETH_UP_FRONT = [  # hang from the lid's edge
    "wewwewwewwewew",
    "wW.wwW.wwW.wWw",
    "w...wW..wW..w.",
    "....w....w....",
]
TEETH_UP_SIDE = [
    "wewwewwewwew",
    "wW.wW.wW.w..",
    ".w..w..w....",
    "............",
]
EYE = [  # looks out of the slit
    ".1221.",
    "123321",
    "123321",
    ".1221.",
]
PUPIL = [
    "54",
    "44",
]
EYELID = [
    ".rmmr.",
    "rmmmmr",
    "mddddm",
    ".kkkk.",
]
BIG_EYE = [  # sits in the throat when the mouth is wide open
    "..112211..",
    ".12222221.",
    "1222332221",
    "1223333221",
    "1222332221",
    ".12222221.",
    "..112211..",
]
BIG_PUPIL = [
    "544",
    "444",
    "444",
]


def wider(rows, middle):
    """A row of a single chest's front → one of a double chest's: 14 + 2 + 14 pixels. Only the left half has the gold tooth."""
    plain = str.maketrans("ygG", "wwW")
    return [r + m + r.translate(plain) for r, m in zip(rows, middle)]


def stretched(rows):
    """The same for even areas: the middle column goes on."""
    return [r[:7] + r[6] * 8 + r[7] * 8 + r[7:] for r in rows]


TONGUE = ["pPqPp", "pPqPp", "pPqPp", "pPpPp", "pPqPp", "pPqPp", "pPqPp", "pPpPp"]  # the last row lies towards the front
TONGUE_TIP = ["pPqPp", "pPqPp", "pPpPp", "pPPPp", "ppPpp", "pppPp"]


def tongue_box(img, u, v, w, h, d, top):
    """Box UV of a tongue piece, `top` = its upper side with the last row at the front."""
    img.rows(u + d, v, top)                       # up
    img.rows(u + d + w, v, ["q" * w] * d)         # down
    for x, n in ((u, d), (u + d, w), (u + d + w, d), (u + 2 * d + w, w)):
        img.rows(x, v + d, ["q" * n] * h)


def glowing(rows):
    """The eye shines in the dark: the material takes the pixel's alpha for the share of the world's light."""
    return [[PALETTE[ch] if len(PALETTE[ch]) == 4 else (*PALETTE[ch], GLOW) for ch in row] for row in rows]


def texture():
    img = Img(128, 64)
    img.rows(14, 0, THROAT)
    img.rows(28, 0, ["d" * 14] * 14)
    for x in (0, 14, 28, 42):
        img.rows(x, 14, GUM_SIDE)
    img.rows(0, 20, PALATE)
    img.rows(16, 20, TEETH_LOW_FRONT)
    img.rows(16, 26, TEETH_LOW_SIDE)
    img.rows(32, 20, TEETH_UP_FRONT)
    img.rows(32, 26, TEETH_UP_SIDE)
    img.pixels(48, 20, glowing(EYE))
    img.pixels(56, 20, glowing(PUPIL))
    img.rows(48, 34, EYELID)
    img.pixels(48, 26, glowing(BIG_EYE))
    img.pixels(59, 26, glowing(BIG_PUPIL))
    tongue_box(img, 0, 36, 5, 1, 8, TONGUE)
    tongue_box(img, 0, 46, 5, 1, 6, TONGUE_TIP)
    img.rows(64, 0, stretched(THROAT))
    img.rows(96, 0, stretched(PALATE))
    img.rows(64, 14, stretched(GUM_SIDE))
    img.rows(64, 20, wider(TEETH_LOW_FRONT, ["..", "..", "..", "wW", "we"]))
    img.rows(64, 26, wider(TEETH_UP_FRONT, ["we", "wW", "..", ".."]))
    return img


# ── models ────────────────────────────────────────────────────────────────────
def plane(origin, size, uv, face, mirror=False):
    """A flat picture with one side only: the material shows it from behind too, and two in one place would flicker."""
    w = size[2] if face in ("east", "west") else size[0]
    h = size[2] if face in ("up", "down") else size[1]
    out = {"uv": [uv[0] + w, uv[1]], "uv_size": [-w, h]} if mirror else {"uv": list(uv), "uv_size": [w, h]}
    return {"origin": origin, "size": size, "uv": {face: out}}


def desc(name, width):
    return {"identifier": f"geometry.prankchest.{name}", "texture_width": width, "texture_height": 64,
            "visible_bounds_width": 4, "visible_bounds_height": 4, "visible_bounds_offset": [0, 1, 0]}


HINGE = [0, 9, 7]
BACK = [0, 0, 7]  # the body stretches away from its back wall, so growing covers the real chest on every side


def box(half):
    """The wood; half = 7 for a chest, 15 for a double chest (half its width in pixels)."""
    return [
        {"name": "root", "pivot": [0, 0, 0]},
        {"name": "body", "parent": "root", "pivot": BACK, "cubes": [
            {"origin": [-half, 0, -7], "size": [2 * half, 10, 14], "uv": [0, 19], "inflate": INFLATE_WOOD},
            # the real latch stays where it is, so it needs a cover; the lifted lid has none, or there would be two
            {"origin": [-1, 7, -8], "size": [2, 4, 1], "uv": [0, 0], "inflate": INFLATE_WOOD},
            # behind the lifted lid: wood instead of the mouth's back
            {"origin": [-half, 10, 7.15], "size": [2 * half, 4, 0], "uv": {"south": {"uv": [28 + 2 * half, 15], "uv_size": [2 * half, 4]}}}]},
        {"name": "lid", "parent": "body", "pivot": HINGE, "cubes": [
            {"origin": [-half, 9, -7], "size": [2 * half, 5, 14], "uv": [0, 0], "inflate": INFLATE_WOOD}]},
    ]


def face(half):
    p, side, wide = PLANE, round(half + PLANE - 7, 2), half > 7
    inside = {"origin": [-half, 9, -7], "size": [2 * half, 5, 14], "uv": [0, 0], "inflate": INFLATE_MOUTH}
    if wide:  # laid out as a box it wouldn't fit into the texture
        inside["uv"] = {"up": {"uv": [64, 0], "uv_size": [30, 14]}, "north": {"uv": [64, 14], "uv_size": [30, 5]},
                        "east": {"uv": [0, 14], "uv_size": [14, 5]}, "west": {"uv": [0, 14], "uv_size": [14, 5]}}
    return [
        {"name": "root", "pivot": [0, 0, 0]},
        {"name": "body", "parent": "root", "pivot": BACK},
        {"name": "mouth", "parent": "body", "pivot": [0, 9, 0], "cubes": [
            inside]},
        {"name": "teeth_low", "parent": "body", "pivot": [0, 10, 0], "cubes": [
            plane([-half, 10, -p], [2 * half, 5, 0], [64 if wide else 16, 20], "north"),
            plane([side, 10, -7], [0, 5, 12], [16, 26], "east", True),
            plane([-side, 10, -7], [0, 5, 12], [16, 26], "west")]},
        {"name": "tongue", "parent": "body", "pivot": [0, 14.6, -1], "cubes": [
            {"origin": [-2.5, 14.1, -9], "size": [5, 1, 8], "uv": [0, 36]}]},
        {"name": "tongue_tip", "parent": "tongue", "pivot": [0, 14.6, -9], "cubes": [
            {"origin": [-2.5, 14.1, -15], "size": [5, 1, 6], "uv": [0, 46], "inflate": -0.02}]},
        {"name": "eye", "parent": "body", "pivot": [-4, 12.1, -p], "cubes": [
            plane([-7, 10.1, -p], [6, 4, 0], [48, 20], "north")]},
        {"name": "pupil", "parent": "eye", "pivot": [-4, 12.1, -p], "cubes": [
            plane([-5, 11.1, -p - 0.03], [2, 2, 0], [56, 20], "north")]},
        {"name": "eyelid", "parent": "eye", "pivot": [-4, 14.1, -p], "cubes": [
            plane([-7, 10.1, -p - 0.05], [6, 4, 0], [48, 34], "north")]},
        {"name": "big_eye", "parent": "body", "pivot": [0, 14.2, -0.5], "cubes": [
            plane([-5, 14.2, -0.5], [10, 7, 0], [48, 26], "north")]},
        {"name": "big_pupil", "parent": "big_eye", "pivot": [0, 17.7, -0.5], "cubes": [
            plane([-1.5, 16.2, -0.56], [3, 3, 0], [59, 26], "north")]},
        {"name": "lid", "parent": "body", "pivot": HINGE, "cubes": [
            plane([-half, 8.75, -7], [2 * half, 0, 14], [96, 0] if wide else [0, 20], "down")]},
        {"name": "teeth_up", "parent": "lid", "pivot": [0, 9, 0], "cubes": [
            plane([-half, 5, -6.9], [2 * half, 4, 0], [64, 26] if wide else [32, 20], "north"),
            plane([round(half - 0.1, 2), 5, -7], [0, 4, 12], [32, 26], "east", True),
            plane([-round(half - 0.1, 2), 5, -7], [0, 4, 12], [32, 26], "west")]},
    ]


def geometry():
    return {"format_version": "1.12.0", "minecraft:geometry": [
        {"description": desc("box", 64), "bones": box(7)}, {"description": desc("face", 128), "bones": face(7)},
        {"description": desc("box_wide", 128), "bones": box(15)}, {"description": desc("face_wide", 128), "bones": face(15)}]}


# ── animations ────────────────────────────────────────────────────────────────
def keys(**at):
    """keys(_0=…, _12=…) → {"0.0": …, "0.12": …} (hundredths of a second)."""
    return {f"{int(k[1:]) / 100:.2f}": v for k, v in at.items()}


def x(**at):
    return keys(**{k: [v, 0, 0] for k, v in at.items()})


def size(**at):
    return keys(**{k: [v, v, v] if isinstance(v, (int, float)) else v for k, v in at.items()})


def lid(*track):
    """The lid's keyframes from (hundredths of a second, degrees it is open).

    A lid that turns around its hinge leans back, and the shut lid of the real chest would come out in front of it. So a
    lid that is open a little also grows forward, just enough to stay in front.
    """
    def forward(deg):
        a = math.radians(deg)
        need = (14.2 + 5.2 * math.sin(a)) / (14.2 * math.cos(a)) + 0.004
        if deg <= 0:
            return 1.0
        if deg <= 16:
            return need
        full = (14.2 + 5.2 * math.sin(math.radians(16))) / (14.2 * math.cos(math.radians(16)))
        return max(1.0, full + (1.0 - full) * (deg - 16) / 8)
    scale = {}
    for (t0, d0), (t1, d1) in zip(track, track[1:]):
        steps = max(1, int(abs(d1 - d0) / 2.5)) if min(d0, d1) < 24 else 1
        for i in range(steps + 1):
            f = i / steps
            scale[round((t0 + (t1 - t0) * f) / 100, 4)] = [1, 1, round(forward(d0 + (d1 - d0) * f), 4)]
    return {"rotation": {f"{t / 100:.2f}": [-d, 0, 0] for t, d in track},
            "scale": {f"{t:.4f}": v for t, v in sorted(scale.items())}}


TO_CAMERA = "query.rotation_to_camera(1) - query.property('prankchest:facing') * 90"  # 0 = straight in front of the chest


def looks(side, up):
    """A pupil that turns to whoever looks at the screen: every player sees it look at themself. Signs and the resting
    height were tried in the retail game (26.71): the angles are the entity's, whose place is the chest's floor."""
    return [f"math.clamp(math.sin({TO_CAMERA}) * {-side * 1.6:g}, -{side}, {side})",
            f"math.clamp((math.sin(query.rotation_to_camera(0)) + 0.45) * {-up * 2.5:g}, -{up}, {up})", 0]


HIDDEN = {"scale": 0}
FLAT = {"scale": [1, 0, 1]}  # teeth pulled in


def teeth(out, back):
    """Teeth come out while the lid flies up and are gone before it shuts."""
    return {"scale": size(**{"_0": [1, 0, 1], f"_{out}": [1, 0, 1], f"_{out + 7}": 1, f"_{back}": 1, f"_{back + 4}": [1, 0, 1]})}


def animations():
    # the snap is at 0.55 s (habits.js, RULES.snap): until then the mouth stays wide open, long enough to be seen
    bite = {"animation_length": 1.3, "loop": "hold_on_last_frame", "bones": {
        "lid": lid((0, 0), (4, 8), (8, 1), (18, 76), (25, 66), (32, 74), (39, 67), (47, 78), (55, 0), (63, 13), (71, 0), (84, 16), (93, 0), (104, 9), (112, 0)),
        # it grows from its back wall: at the snap its front is half a block nearer
        "body": {"scale": size(_0=1, _8=1, _18=[1.08, 1.08, 1.12], _32=[1.1, 1.1, 1.18], _47=[1.16, 1.16, 1.32], _55=[1.24, 1.08, 1.6], _66=[1.08, 1.04, 1.2],
                               _78=1.01, _88=1.03, _98=1.0)},
        "teeth_low": teeth(10, 50), "teeth_up": teeth(10, 50),
        "tongue": {
            "scale": size(_0=0, _12=0, _18=1, _50=1, _54=0),
            "rotation": x(_0=0, _18=-14, _28=4, _38=-10, _47=2)},
        "tongue_tip": {"rotation": x(_0=0, _18=10, _28=62, _38=24, _47=54)},
        "eye": HIDDEN,
        "big_eye": {"scale": size(_0=0, _12=0, _17=1, _49=1, _53=0)},
    }}
    lick = {"animation_length": 1.5, "loop": "hold_on_last_frame", "bones": {
        "lid": lid((0, 0), (20, 40), (105, 40), (120, 0), (127, 5), (134, 0)),
        "body": {"scale": size(_0=1, _20=1.03, _105=1.03, _120=1.05, _134=1)},
        "teeth_low": {"scale": size(_0=[1, 0, 1], _12=[1, 0, 1], _20=[1, 0.6, 1], _105=[1, 0.6, 1], _112=[1, 0, 1])}, "teeth_up": teeth(12, 105),
        "tongue": {
            "scale": size(_0=0, _16=0, _24=1, _103=1, _110=0),
            "rotation": x(_0=0, _24=-2, _45=-16, _60=0, _80=-18, _95=0)},
        "tongue_tip": {"rotation": x(_0=0, _24=70, _45=-34, _60=74, _80=-38, _95=60)},
        "eye": HIDDEN, "big_eye": HIDDEN,
    }}
    peek = {"animation_length": 0.8, "loop": "hold_on_last_frame", "bones": {
        "lid": lid((0, 0), (18, 5), (34, 5), (74, 22), (80, 21)),
        "teeth_low": FLAT, "teeth_up": FLAT, "tongue": HIDDEN, "big_eye": HIDDEN,
        "eye": {"scale": size(_0=0, _44=0, _54=1)},
    }}
    blink = {"animation_length": 4.0, "loop": True, "bones": {
        "eyelid": {"scale": keys(_0=[1, 0, 1], _150=[1, 0, 1], _156=[1, 1, 1], _160=[1, 1, 1], _166=[1, 0, 1], _176=[1, 0, 1], _182=[1, 1, 1],
                                 _186=[1, 1, 1], _192=[1, 0, 1], _400=[1, 0, 1])}}}
    look = {"loop": True, "bones": {"pupil": {"position": looks(1.4, 0.8)}, "big_pupil": {"position": looks(2.4, 1.4)}}}
    shut = {"animation_length": 0.3, "loop": "hold_on_last_frame", "bones": {
        "lid": lid((0, 21), (8, 0), (13, 3), (18, 0)),
        "teeth_low": FLAT, "teeth_up": FLAT, "tongue": HIDDEN, "big_eye": HIDDEN,
        "eye": {"scale": size(_0=1, _5=0)},
    }}
    chew = {"animation_length": 1.3, "loop": "hold_on_last_frame", "bones": {
        "lid": lid((0, 0), (9, 13), (17, 0), (28, 19), (36, 0), (46, 11), (54, 0), (64, 21), (73, 0), (84, 14), (92, 0), (104, 6), (110, 0)),
        "body": {"scale": size(_0=1, _9=[1.07, 1.02, 1.04], _17=[1.02, 1.05, 1.02], _28=[1.08, 1.01, 1.05], _36=[1.02, 1.05, 1.02], _46=[1.06, 1.02, 1.04],
                               _54=[1.02, 1.05, 1.02], _64=[1.08, 1.01, 1.05], _73=[1.02, 1.05, 1.02], _84=[1.05, 1.01, 1.03], _104=1)},
        "teeth_low": FLAT, "teeth_up": FLAT, "tongue": HIDDEN, "eye": HIDDEN, "big_eye": HIDDEN,
    }}
    named = {"bite": bite, "lick": lick, "peek": peek, "blink": blink, "look": look, "shut": shut, "chew": chew}
    out = {f"animation.prankchest.{k}": v for k, v in named.items()}
    # the model is turned by the entity's property, so it stands right from its first frame
    out["animation.prankchest.turn"] = {"loop": True, "bones": {"root": {"rotation": [0, "query.property('prankchest:facing') * 90", 0]}}}
    # until the server's values arrive (they come right after the entity itself) there is no picture at all
    out["animation.prankchest.none"] = {"loop": True, "bones": {"root": {"scale": 0}}}
    # nothing inside shows while the lid is shut
    out["animation.prankchest.rest"] = {"loop": True, "bones": {
        "teeth_low": FLAT, "teeth_up": FLAT, "tongue": HIDDEN, "eye": HIDDEN, "big_eye": HIDDEN}}
    return {"format_version": "1.8.0", "animations": out}


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + "\n")


if __name__ == "__main__":
    texture().save(RP / "textures/prankchest/face.png")
    write(RP / "models/entity/prankchest_face.geo.json", geometry())
    write(RP / "animations/prankchest_face.animation.json", animations())
    print("wrote the face into", RP)

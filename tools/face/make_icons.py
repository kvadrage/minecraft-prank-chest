#!/usr/bin/env python3
"""The two pictures of the sound switch in the P-Book: a loudspeaker with its waves (on), the same one dull and crossed out (off).

    python3 tools/face/make_icons.py [folder]     # rewrites both files, in src/resource_pack or in the folder

The game has no such pair. What stood here until 0.6.1 looked the wrong way round: "off" was its white loudspeaker with three waves,
"on" the brown one without any.

16x16 like the items beside them (clock, bone, stick). They stand on the form's dark panel, not on the button, so they are light.
A unit test (tests/unit/face.test.mjs) runs this too: nobody edits the files by hand.

Writes textures/prankchest/sound_on.png and textures/prankchest/sound_off.png
"""
import sys

sys.dont_write_bytecode = True
from make_face import RP, Img  # noqa: E402

NONE = (0, 0, 0, 0)
RIM, WAVE, STROKE, STROKE_EDGE = (58, 60, 68), (92, 200, 255), (255, 74, 62), (158, 24, 26)
#        light            middle           dark
BRIGHT = (246, 246, 242), (205, 207, 210), (150, 153, 160)
DULL = (178, 181, 188), (146, 149, 157), (112, 115, 123)

SPEAKER = [  # o the rim, w l s light to dark
    "................",
    ".......oo.......",
    "......owo.......",
    ".....owwo.......",
    "....owwwo.......",
    ".ooowwwwo.......",
    ".osowwwwo.......",
    ".osowwwwo.......",
    ".osowwwlo.......",
    ".osowwllo.......",
    ".oooollso.......",
    "....ollso.......",
    ".....olso.......",
    "......oso.......",
    ".......oo.......",
    "................",
]
WAVES = [
    [(10, 6), (11, 7), (11, 8), (10, 9)],
    [(11, 4), (12, 5), (13, 6), (13, 7), (13, 8), (13, 9), (12, 10), (11, 11)],
    [(12, 2), (13, 3), (14, 4), (15, 5), (15, 6), (15, 7), (15, 8), (15, 9), (15, 10), (14, 11), (13, 12), (12, 13)],
]


def speaker(shades):
    colours = {".": NONE, "o": RIM, **dict(zip("wls", shades))}
    im = Img(16, 16)
    im.pixels(0, 0, [[colours[c] for c in row] for row in SPEAKER])
    return im


def sound_on():
    im = speaker(BRIGHT)
    for wave in WAVES:
        for x, y in wave:
            im.put(x, y, WAVE)
    return im


def sound_off():
    im = speaker(DULL)
    for i in range(1, 15):  # from corner to corner, two wide, with a dark edge below
        im.put(i - 1, i, STROKE_EDGE)
        im.put(i, i, STROKE)
        im.put(i + 1, i, STROKE)
    return im


if __name__ == "__main__":
    sound_on().save(RP / "textures/prankchest/sound_on.png")
    sound_off().save(RP / "textures/prankchest/sound_off.png")
    print("wrote the two icons into", RP)

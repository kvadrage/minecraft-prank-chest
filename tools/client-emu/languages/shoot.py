#!/usr/bin/env python3
"""Show the pages of the viewer pack one by one and photograph them on the retail client.

    shoot.py OUTDIR [lang,lang… | all] [page number,…]     then   shoot.py --sheet LANG OUT.png OUTDIR [columns]

Before: pages.mjs, a scene started with SCENE_VIEWER=1, and the game standing in its world (see README.md). Another server with the
viewer pack: SHOOT_CONTAINER=<its container> SHOOT_CONSOLE=<the pipe its console reads>."""
import io
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

HERE = Path(__file__).resolve().parent
ADB = ["adb", "-s", "emulator-5570"]
CONTAINER = os.environ.get("SHOOT_CONTAINER", "prankchest-x-codex-render")
CONSOLE = os.environ.get("SHOOT_CONSOLE", "/tmp/render-console")
SIZE = (2400, 1080)


def shot():
    png = subprocess.run(ADB + ["exec-out", "screencap", "-p"], capture_output=True, check=True).stdout
    im = Image.open(io.BytesIO(png)).convert("RGB")
    if im.size != SIZE:
        sys.exit(f"screen is {im.size}, expected {SIZE}")
    return im


def settled(im):
    """The window slides in. It stands still when its light title bar reaches both sides of its place."""
    def grey(xy):
        c = im.getpixel(xy)
        return min(c) > 170 and max(c) - min(c) < 14
    form, message = ((664, 80), (1738, 80)), ((700, 130), (1690, 130))
    return all(map(grey, form)) or all(map(grey, message))


def written(im):
    """What is written in the window: its bright pixels. The world behind it, which moves, is darker than that; the scroll bar at the
    right, which fades out by itself, is left out."""
    return im.crop((660, 60, 1690, 1060)).convert("L").point(lambda v: 255 if v > 150 else 0)


def same(a, b):
    return bool(a and b) and ImageChops.difference(a, b).histogram()[255] < 200


def at_rest(old=None, seconds=8):
    """(frame, True) as soon as the window stands still, twice the same. With `old`, what the page before looked like: only once
    something else stands there. On a busy computer the old page stays on the screen for a while, and stands still as well."""
    end, before = time.time() + seconds, None
    while True:
        frame = shot()
        now = written(frame)
        if settled(frame) and same(now, before) and not same(now, old):
            return frame, True
        if time.time() > end:
            return frame, False
        before = now


def shoot(out, langs, ids):
    pages = json.loads(re.search(r"export const PAGES = (.*);\s*$",
                                 (HERE / "viewer/scripts/pages.js").read_text(encoding="utf-8"), re.S)[1])
    out.mkdir(parents=True, exist_ok=True)
    console = subprocess.Popen(["docker", "exec", "-i", CONTAINER, "bash", "-c", f"cat > {CONSOLE}"],
                               stdin=subprocess.PIPE, text=True, bufsize=1)
    count, bad, start, last, old, texts = 0, 0, time.time(), None, None, None
    for i, page in enumerate(pages):
        if (langs and page["lang"] not in langs) or (ids and page["id"][:2] not in ids):
            continue
        if page["lang"] != last:
            last = page["lang"]
            print(last, f"{time.time() - start:.0f} s", flush=True)
        console.stdin.write(f"scriptevent pages:show {i}\n")
        console.stdin.flush()
        time.sleep(0.4)
        before, texts = texts, [page[k] for k in ("title", "body", "b1", "b2", "buttons", "fields")]
        frame, fine = at_rest(None if texts == before else old)
        frames = [frame]
        wide = 110 if page["lang"][:2] in ("ja", "ko", "zh") else 230
        buttons = len(page["buttons"])
        long = page["kind"] == "action" and (len(page["body"]) > wide or buttons > 2)
        for _ in range(2 if buttons > 4 else 1 if long else 0):
            subprocess.run(ADB + ["shell", "input", "swipe", "1200", "800", "1200", "420", "250"], check=True)
            time.sleep(0.2)
            frame, still = at_rest()    # now and then the game takes the swipe for a tap on a button, and the window closes
            fine = fine and still
            frames.append(frame)
        if not fine:
            bad += 1
            print("no window, or still the page before:", page["lang"], page["id"], flush=True)
        old = written(frame)
        for k, f in enumerate(frames):
            f.save(out / f"{page['lang']}-{page['id']}-{k}.png", compress_level=1)
        count += 1
    console.stdin.write("scriptevent pages:close 0\n")
    console.stdin.close()
    console.wait()
    print(f"{count} pages in {time.time() - start:.0f} s, {bad} not seen as they should be")
    return 1 if bad or not count else 0


def sheet(lang, target, source, columns):
    files = sorted(source.glob(lang + "-*.png"))
    if not files:
        sys.exit(f"no frames of {lang} in {source}")
    side, head = 330, 12
    im = Image.new("RGB", (side * columns, (side + head) * -(-len(files) // columns)))
    draw = ImageDraw.Draw(im)
    for i, f in enumerate(files):
        x, y = i % columns * side, i // columns * (side + head)
        im.paste(Image.open(f).convert("RGB").crop((640, 20, 1760, 1060)).resize((side, side), Image.LANCZOS), (x, y + head))
        draw.text((x + 4, y), f.stem, fill=(255, 255, 0))
    im.save(target)
    print(lang, len(files), "frames", im.size)


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) >= 4 and a[0] == "--sheet":
        sheet(a[1], a[2], Path(a[3]), int(a[4]) if len(a) > 4 else 8)
    elif a and not a[0].startswith("-"):
        sys.exit(shoot(Path(a[0]), set(a[1].split(",")) if len(a) > 1 and a[1] != "all" else None,
                       set(a[2].split(",")) if len(a) > 2 else None))
    else:
        sys.exit(__doc__)

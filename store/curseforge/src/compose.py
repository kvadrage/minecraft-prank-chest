#!/usr/bin/env python3
"""Compose the Prank Chest store images from REAL game screenshots (retail Android 1.26.70.3).

No generated art: every picture is a crop of an in-game frame; labels are drawn by this script with a hand-made
5x7 pixel font. Usage:
  compose.py avatar   <frame.png> <x0,y0,x1,y1 chest box> <out.png>
  compose.py beforeafter <before.png> <after.png> <x0,y0,x1,y1 chest-ui box> <out.png> [label_before] [label_after]
  compose.py crop169  <frame.png> <out.png> [center_x]
  compose.py banner   <before.png> <after.png> <x0,y0,x1,y1 box> <chest_frame.png> <x0,y0,x1,y1 chest box> <out.png>
  compose.py sample   <out.png>      (font check)
"""
import sys
from PIL import Image, ImageDraw, ImageFilter

# 5x7 pixel font (uppercase, digits, a few signs). Each glyph: 7 rows of 5 bits ('#' = on).
G = {
    'A': [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
    'B': ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
    'C': [".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."],
    'D': ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
    'E': ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
    'F': ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
    'G': [".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".####"],
    'H': ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
    'I': ["###", ".#.", ".#.", ".#.", ".#.", ".#.", "###"],
    'J': ["....#", "....#", "....#", "....#", "#...#", "#...#", ".###."],
    'K': ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
    'L': ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
    'M': ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
    'N': ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
    'O': [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
    'P': ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
    'Q': [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"],
    'R': ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
    'S': [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
    'T': ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
    'U': ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
    'V': ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
    'W': ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"],
    'X': ["#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"],
    'Y': ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
    'Z': ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"],
    '0': [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."],
    '1': ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
    '2': [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
    '3': ["####.", "....#", "....#", ".###.", "....#", "....#", "####."],
    '4': ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
    '5': ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
    '6': [".###.", "#....", "#....", "####.", "#...#", "#...#", ".###."],
    '7': ["#####", "....#", "...#.", "..#..", ".#...", ".#...", ".#..."],
    '8': [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
    '9': [".###.", "#...#", "#...#", ".####", "....#", "....#", ".###."],
    '?': [".###.", "#...#", "....#", "...#.", "..#..", ".....", "..#.."],
    '!': ["#", "#", "#", "#", "#", ".", "#"],
    '.': [".", ".", ".", ".", ".", ".", "#"],
    ',': ["..", "..", "..", "..", "..", ".#", "#."],
    '-': [".....", ".....", ".....", "#####", ".....", ".....", "....."],
    ':': [".", "#", ".", ".", ".", "#", "."],
    "'": ["#", "#", ".", ".", ".", ".", "."],
    '>': ["#....", ".#...", "..#..", "...#.", "..#..", ".#...", "#...."],
    ' ': ["...", "...", "...", "...", "...", "...", "..."],
}


def text_size(text, s):
    w = sum((len(G[c][0]) + 1) * s for c in text) - s
    return w, 7 * s


def pixel_text(img, text, x, y, s, color, shadow=(0, 0, 0, 200), off=None):
    """Draw text with blocks of s×s pixels and a hard drop shadow (like the game's own text)."""
    d = ImageDraw.Draw(img)
    off = off if off is not None else max(1, s // 2)
    for pass_, col, dx in (("shadow", shadow, off), ("text", color, 0)):
        if col is None:
            continue
        cx = x
        for c in text:
            g = G[c]
            for r, row in enumerate(g):
                for k, ch in enumerate(row):
                    if ch == '#':
                        x0, y0 = cx + k * s + dx, y + r * s + dx
                        d.rectangle([x0, y0, x0 + s - 1, y0 + s - 1], fill=col)
            cx += (len(g[0]) + 1) * s
    return img


def box(arg):
    return tuple(int(v) for v in arg.split(','))


def crisp(img, w, h):
    return img.resize((w, h), Image.NEAREST)


def avatar(frame, chest_box, out):
    src = Image.open(frame).convert('RGB')
    chest = src.crop(chest_box)
    size = 400
    # background: the same frame, blurred and darkened (sky + grass of the real world)
    bg = src.crop((chest_box[0] - 300, chest_box[1] - 250, chest_box[2] + 300, chest_box[3] + 250)).resize((size, size))
    bg = bg.filter(ImageFilter.GaussianBlur(6)).point(lambda v: int(v * 0.55))
    scale = min(300 / chest.width, 300 / chest.height)
    cw, ch = int(chest.width * scale), int(chest.height * scale)
    bg.paste(crisp(chest, cw, ch), ((size - cw) // 2, size - ch - 22))
    img = bg.convert('RGBA')
    pixel_text(img, '?', size - 118, 18, 14, (255, 214, 64, 255), off=5)
    img.convert('RGB').save(out)


def before_after(before, after, ui_box, out, lb='BEFORE', la='50 SECONDS LATER'):
    W, H = 1920, 1080
    b = Image.open(before).convert('RGB').crop(ui_box)
    a = Image.open(after).convert('RGB').crop(ui_box)
    canvas = Image.new('RGB', (W, H), (24, 28, 32))
    pad, top = 40, 150
    pw = (W - 3 * pad) // 2
    ph = int(b.height * pw / b.width)
    if ph > H - top - pad:
        ph = H - top - pad
        pw = int(b.width * ph / b.height)
    x1 = (W - 2 * pw - pad) // 2
    canvas.paste(b.resize((pw, ph), Image.LANCZOS), (x1, top))
    canvas.paste(a.resize((pw, ph), Image.LANCZOS), (x1 + pw + pad, top))
    img = canvas.convert('RGBA')
    for label, cx, col in ((lb, x1 + pw // 2, (235, 235, 235, 255)), (la, x1 + pw + pad + pw // 2, (255, 214, 64, 255))):
        tw, th = text_size(label, 9)
        pixel_text(img, label, cx - tw // 2, (top - th) // 2, 9, col, off=4)
    img.convert('RGB').save(out)


def crop169(frame, out, cx=None):
    src = Image.open(frame).convert('RGB')
    W, H = src.size
    tw = int(H * 16 / 9)
    cx = int(cx) if cx else W // 2
    x0 = max(0, min(W - tw, cx - tw // 2))
    src.crop((x0, 0, x0 + tw, H)).resize((1920, 1080), Image.LANCZOS).save(out)


def banner(before, after, ui_box, chest_frame, chest_box, out):
    W, H = 720, 340
    img = Image.new('RGBA', (W, H), (24, 28, 32, 255))
    src = Image.open(chest_frame).convert('RGB')
    bg = src.crop((chest_box[0] - 500, chest_box[1] - 200, chest_box[2] + 500, chest_box[3] + 200)).resize((W, H))
    bg = bg.filter(ImageFilter.GaussianBlur(5)).point(lambda v: int(v * 0.45))
    img.paste(bg, (0, 0))
    chest = src.crop(chest_box)
    s = 170 / chest.height
    img.paste(crisp(chest, int(chest.width * s), 170), (40, 130))
    b = Image.open(before).convert('RGB').crop(ui_box)
    a = Image.open(after).convert('RGB').crop(ui_box)
    tw = 200
    th = int(b.height * tw / b.width)
    img.paste(b.resize((tw, th), Image.LANCZOS), (250, 150))
    img.paste(a.resize((tw, th), Image.LANCZOS), (480, 150))
    pixel_text(img, '>', 460, 150 + th // 2 - 10, 3, (255, 214, 64, 255))
    t = 'PRANK CHEST'
    w, h = text_size(t, 7)
    pixel_text(img, t, (W - w) // 2, 34, 7, (255, 255, 255, 255), off=4)
    sub = 'IT LOOKS LIKE A CHEST. IT IS NOT YOUR FRIEND.'
    w2, h2 = text_size(sub, 2)
    pixel_text(img, sub, (W - w2) // 2, 34 + h + 18, 2, (255, 214, 64, 255), off=2)
    img.convert('RGB').save(out)


def sample(out):
    img = Image.new('RGBA', (900, 200), (24, 28, 32, 255))
    pixel_text(img, 'PRANK CHEST ?', 20, 20, 8, (255, 255, 255, 255))
    pixel_text(img, 'BEFORE  50 SECONDS LATER', 20, 110, 4, (255, 214, 64, 255))
    img.convert('RGB').save(out)


if __name__ == '__main__':
    cmd, *a = sys.argv[1:]
    if cmd == 'avatar':
        avatar(a[0], box(a[1]), a[2])
    elif cmd == 'beforeafter':
        before_after(a[0], a[1], box(a[2]), a[3], *(a[4:6]))
    elif cmd == 'crop169':
        crop169(a[0], a[1], *(a[2:3]))
    elif cmd == 'banner':
        banner(a[0], a[1], box(a[2]), a[3], box(a[4]), a[5])
    elif cmd == 'sample':
        sample(a[0])
    else:
        sys.exit(__doc__)

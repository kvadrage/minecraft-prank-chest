#!/usr/bin/env python3
"""Build the Prank Chest store images from the retail-game frames captured on 2026-12-12 (tools/client-emu scene).

Run: PYTHONPATH=<client-emu local>/pylibs python3 store/curseforge/src/make_store_images.py [picture ...]
     (cover, spot, pages, avatar, banner; none = all). OUT=<dir> writes somewhere else.
The raw frames live in the gitignored client-emu task folder (captures/store-raw-2026-12-12).

The avatar is the pack icon. Every other picture is a crop of a real in-game frame (Minecraft 1.26.70.3, Android); text
overlays use the hand-made pixel font in compose.py. Output: store/curseforge/images/ in the repo.
"""
import os
import sys
from pathlib import Path
from PIL import Image, ImageFilter

sys.path.insert(0, str(Path(__file__).parent))
from compose import pixel_text, text_size  # noqa: E402

ROOT = Path(__file__).resolve().parents[3]
PACK_ICON = ROOT / 'src/behavior_pack/pack_icon.png'
RAW = ROOT / 'docs/agents/tasks/2026-11-30-client-emulation/artifacts/local/captures/store-raw-2026-12-12'
SHOTS = RAW
WALK = RAW
OUT = Path(os.environ.get('OUT') or Path(__file__).resolve().parents[1] / 'images')
OUT.mkdir(parents=True, exist_ok=True)
YELLOW, WHITE = (255, 214, 64, 255), (255, 255, 255, 255)


def load(p):
    return Image.open(p).convert('RGB')


def crop169(img, cx=None, top=0, bottom=None):
    W, H = img.size
    bottom = bottom or H
    h = bottom - top
    w = int(h * 16 / 9)
    cx = cx if cx is not None else W // 2
    x0 = max(0, min(W - w, cx - w // 2))
    return img.crop((x0, top, x0 + w, bottom)).resize((1920, 1080), Image.LANCZOS)


def save(img, name):
    p = OUT / name
    img.convert('RGB').save(p, optimize=True)
    print(p, img.size, p.stat().st_size // 1024, 'KB')


def label_band(img, text, y, s, col):
    w, h = text_size(text, s)
    pixel_text(img, text, (img.width - w) // 2, y, s, col, off=max(2, s // 2))


# 1. cover: before → 50 seconds later (the chest grid of the same P-Chest)
def cover():
    bg = crop169(load(SHOTS / 'spot6.png'), top=80).filter(ImageFilter.GaussianBlur(10)).point(lambda v: int(v * 0.38))
    img = bg.convert('RGBA')
    grid = (1376, 152, 2226, 584)          # the first three rows of the chest (6 columns)
    b = load(SHOTS / 'before1.png').crop(grid)
    a = load(SHOTS / 'after1.png').crop(grid)
    pw = 860
    ph = int(b.height * pw / b.width)
    y = 400
    gap = 80
    x1 = (1920 - 2 * pw - gap) // 2
    for panel, x in ((b, x1), (a, x1 + pw + gap)):
        frame = Image.new('RGB', (pw + 12, ph + 12), (20, 20, 20))
        frame.paste(panel.resize((pw, ph), Image.NEAREST if panel.width >= pw else Image.LANCZOS), (6, 6))
        img.paste(frame, (x - 6, y - 6))
    label_band(img, 'PUT YOUR LOOT IN. WAIT 50 SECONDS.', 110, 9, WHITE)
    for text, x, col in (('BEFORE', x1, WHITE), ('50 SECONDS LATER', x1 + pw + gap, YELLOW)):
        w, h = text_size(text, 8)
        pixel_text(img, text, x + (pw - w) // 2, y - 110, 8, col, off=4)
    pixel_text(img, '>', x1 + pw + gap // 2 - 14, y + ph // 2 - 28, 8, YELLOW, off=4)
    save(img, 'gallery-01-before-after.png')


# 2. which one is the prank chest?
def spot():
    img = crop169(load(SHOTS / 'spot6.png'), top=80).convert('RGBA')
    label_band(img, 'WHICH ONE IS THE PRANK CHEST?', 46, 9, WHITE)
    save(img, 'gallery-04-which-one.png')


# 3. P-Book pages, the chest check, the recipe, the creative inventory (plain crops of real frames)
def pages():
    save(crop169(load(WALK / 'main.png')), 'gallery-05-pbook.png')
    save(crop169(load(WALK / 'wbw.ingots.png')), 'gallery-06-what-becomes-what.png')
    save(crop169(load(WALK / 'delay.png')), 'gallery-07-delay.png')
    save(crop169(load(SHOTS / 'check2.png')), 'gallery-08-chest-check.png')
    fr = load(SHOTS / 'ct4.png')
    bg = fr.resize((1920, 1080), Image.LANCZOS).filter(ImageFilter.GaussianBlur(14)).point(lambda v: int(v * 0.4)).convert('RGBA')
    panel = fr.crop((1322, 15, 2222, 885))   # the crafting panel, right of the item tooltip
    ph = 860
    pw = int(panel.width * ph / panel.height)
    bg.paste(panel.resize((pw, ph), Image.LANCZOS), ((1920 - pw) // 2, 180))
    label_band(bg, 'CRAFT IT LIKE A CHEST, PLUS A LITTLE SURPRISE', 60, 6, WHITE)
    save(bg, 'gallery-09-recipe.png')
    save(crop169(load(SHOTS / 'inv5.png'), cx=960), 'gallery-10-creative.png')


# 4. avatar: the pack's own picture (the owner's choice, 2026-12-21), so the page and the game's pack list show the same.
# Cut out 1:1, not scaled: its drawn "pixels" are about 6.5 px wide and any scaling blurs them.
def avatar():
    save(load(PACK_ICON).crop((56, 49, 456, 449)), 'avatar-400x400.png')


# 5. MCPEDL banner 720x340: the two chests + the title
def banner():
    src = load(SHOTS / 'spot2.png')
    img = src.crop((280, 150, 2120, 1020)).resize((720, 340), Image.LANCZOS).convert('RGBA')
    shade = Image.new('RGBA', img.size, (0, 0, 0, 0))
    for yy in range(180, 340):
        a = int(190 * (yy - 180) / 160)
        for xx in range(720):
            shade.putpixel((xx, yy), (0, 0, 0, a))
    img = Image.alpha_composite(img, shade)
    label_band(img, 'PRANK CHEST', 214, 7, WHITE)
    label_band(img, 'ONE OF THESE IS NOT YOUR FRIEND', 284, 3, YELLOW)
    save(img, 'mcpedl-banner-720x340.png')


if __name__ == '__main__':
    ALL = {f.__name__: f for f in (cover, spot, pages, avatar, banner)}
    for name in sys.argv[1:] or ALL:
        ALL[name]()

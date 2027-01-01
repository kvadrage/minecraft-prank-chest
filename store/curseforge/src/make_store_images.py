#!/usr/bin/env python3
"""Build the Prank Chest store images from frames of the retail game (Android, in the emulator).

Run: PYTHONPATH=<client-emu local>/pylibs python3 store/curseforge/src/make_store_images.py [picture ...]
     (the names in ALL below; none = all). OUT=<dir> writes somewhere else.
The raw frames live in the gitignored client-emu task folder: captures/store-raw-2026-12-12 (0.5.1 on 1.26.70.3, what hasn't
changed since), captures/store-raw-2026-12-29 and store-raw-2026-12-29b (0.6.3 on 1.26.71.1, a film scene: film/photos.py and
photos2.py there), store-raw-2026-12-30 (0.6.4, the pages of the book whose words changed: film/photos3.py). Nothing is staged that the game doesn't do by itself; for the banner the bite was held still where the mouth is
widest open.

The avatar is the pack icon. Every other picture is a crop of a real in-game frame; text overlays use the hand-made pixel font in
compose.py. Output: store/curseforge/images/ in the repo.
"""
import os
import sys
from pathlib import Path
from PIL import Image, ImageFilter

sys.path.insert(0, str(Path(__file__).parent))
from compose import pixel_text, text_size  # noqa: E402

ROOT = Path(__file__).resolve().parents[3]
PACK_ICON = ROOT / 'src/behavior_pack/pack_icon.png'
CAPTURES = Path(os.environ.get('CAPTURES') or ROOT / 'docs/agents/tasks/2026-11-30-client-emulation/artifacts/local/captures')
RAW = CAPTURES / 'store-raw-2026-12-12'
NEW = CAPTURES / 'store-raw-2026-12-29'
LAST = CAPTURES / 'store-raw-2026-12-29b'
BOOK = CAPTURES / 'store-raw-2026-12-30'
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


def strip(img, text, y, s, col=WHITE, pad=34):
    """The line on a dark strip across the whole picture: it has to be read at 200 pixels, too"""
    w, h = text_size(text, s)
    shade = Image.new('RGBA', img.size, (0, 0, 0, 0))
    shade.paste((0, 0, 0, 165), (0, y - pad, img.width, y + h + pad))
    img = Image.alpha_composite(img, shade)
    label_band(img, text, y, s, col)
    return img


# 1. before → 50 seconds later: the same P-Chest, eight things
def cover():
    img = crop169(load(RAW / 'spot6.png'), top=80).filter(ImageFilter.GaussianBlur(10)).point(lambda v: int(v * 0.38)).convert('RGBA')
    grid = (1384, 158, 1944, 442)          # four columns and two rows of the chest
    b = load(LAST / 'eight_before.png').crop(grid)
    a = load(LAST / 'eight_after.png').crop(grid)
    pw = 860
    ph = int(b.height * pw / b.width)
    y = 420
    gap = 80
    x1 = (1920 - 2 * pw - gap) // 2
    for panel, x in ((b, x1), (a, x1 + pw + gap)):
        frame = Image.new('RGB', (pw + 12, ph + 12), (20, 20, 20))
        frame.paste(panel.resize((pw, ph), Image.LANCZOS), (6, 6))
        img.paste(frame, (x - 6, y - 6))
    label_band(img, 'PUT YOUR LOOT IN. WAIT 50 SECONDS.', 110, 9, WHITE)
    for text, x, col in (('BEFORE', x1, WHITE), ('50 SECONDS LATER', x1 + pw + gap, YELLOW)):
        w, h = text_size(text, 8)
        pixel_text(img, text, x + (pw - w) // 2, y - 110, 8, col, off=4)
    pixel_text(img, '>', x1 + pw + gap // 2 - 14, y + ph // 2 - 28, 8, YELLOW, off=4)
    label_band(img, 'THE BREAD? GONE.', y + ph + 70, 6, WHITE)
    save(img, 'gallery-01-before-after.png')


# 2. the two new chests (0.6.3), and all of them in a row
def chomper():
    """Somebody beside a chest that bites"""
    img = crop169(load(LAST / 'bite_near2/013.png'), cx=1180, top=84).convert('RGBA')
    save(strip(img, 'IT LOOKED LIKE A NORMAL CHEST.', 930, 9), 'gallery-02-chomper.png')


def eye():
    img = crop169(load(LAST / 'eyes_a.png'), cx=1010, top=84).convert('RGBA')
    save(strip(img, "IT ONLY LOOKS WHEN YOU DON'T.", 930, 9), 'gallery-03-eye.png')


def row():
    """A P-Chest, a P-Chomper, a P-Shuffler and a normal one"""
    img = crop169(load(NEW / 'row_wide.png'), top=84).convert('RGBA')
    label_band(img, 'THREE OF THESE HAVE A BAD HABIT.', 905, 9, WHITE)
    save(img, 'gallery-11-four-chests.png')


def panels(bg, panels_, title, labels, y, pw, gap, arrow=True, name='', below=''):
    """Two or three cut-outs side by side on a dark, blurred frame"""
    img = crop169(load(bg), top=84).filter(ImageFilter.GaussianBlur(10)).point(lambda v: int(v * 0.38)).convert('RGBA')
    x = (1920 - len(panels_) * pw - (len(panels_) - 1) * gap) // 2
    for k, (panel, (text, col)) in enumerate(zip(panels_, labels)):
        ph = int(panel.height * pw / panel.width)
        frame = Image.new('RGB', (pw + 12, ph + 12), (20, 20, 20))
        frame.paste(panel.resize((pw, ph), Image.LANCZOS), (6, 6))
        img.paste(frame, (x - 6, y - 6))
        s = 7
        while text_size(text, s)[0] > pw:
            s -= 1
        w, h = text_size(text, s)
        pixel_text(img, text, x + (pw - w) // 2, y - 40 - h, s, col, off=max(2, s // 2))
        if arrow and k:
            pixel_text(img, '>', x - gap // 2 - 14, y + ph // 2 - 28, 8, YELLOW, off=4)
        x += pw + gap
    label_band(img, title, 96, 8, WHITE)
    if below:
        label_band(img, below, 896, 6, WHITE)
    save(img, name)


def shuffler():
    """The chest window before and after, as on a PC or a console: nine slots in a row, and the ten stacks make a face.
    (On a phone a row has six slots, and the things land in every second one: shuffle_touch_*.png.)"""
    grid = (780, 172, 1620, 510)           # the chest's own three rows with their heading
    panels(NEW / 'row_wide.png', [load(NEW / f'shuffle_pc_{w}.png').crop(grid) for w in ('before', 'after')],
           'SORT YOUR THINGS. CLOSE IT. TURN AWAY.', (('BEFORE', WHITE), ('AFTER', YELLOW)), 420, 860, 80, name='gallery-12-shuffler.png', below='NOTHING IS LOST. IT JUST MOVES.')


# 3. P-Book pages, the chest check, the recipes (crops of real frames)
def pages():
    save(crop169(load(BOOK / 'book_main.png'), top=134, bottom=1040), 'gallery-05-pbook.png')  # without its title: that names the version
    save(crop169(load(BOOK / 'book_bite0.png')), 'gallery-13-take.png')
    save(crop169(load(RAW / 'wbw.ingots.png')), 'gallery-06-what-becomes-what.png')
    save(crop169(load(BOOK / 'check_waiting.png'), cx=1200, top=14, bottom=640), 'gallery-08-chest-check.png')  # with the usual delay of 50 seconds


def recipes():
    """The crafting grid of the game itself, right of its list; what comes out is written below (the game's own arrow runs into the name)"""
    crop = (1500, 106, 1932, 540)
    img = crop169(load(NEW / 'row_wide.png'), top=84).filter(ImageFilter.GaussianBlur(10)).point(lambda v: int(v * 0.38)).convert('RGBA')
    pw, gap, y = 520, 60, 316
    ph = int((crop[3] - crop[1]) * pw / (crop[2] - crop[0]))
    x = (1920 - 3 * pw - 2 * gap) // 2
    for k, middle, name in (('worse', 'REDSTONE DUST', 'P-CHEST'), ('bite', 'A BONE', 'P-CHOMPER'), ('shuffle', 'A STICK', 'P-SHUFFLER')):
        frame = Image.new('RGB', (pw + 12, ph + 12), (20, 20, 20))
        frame.paste(load(NEW / f'recipe_{k}.png').crop(crop).resize((pw, ph), Image.LANCZOS), (6, 6))
        img.paste(frame, (x - 6, y - 6))
        for text, s, yy, col in ((middle, 6, y - 78, YELLOW), (name, 8, y + ph + 44, WHITE)):
            w, h = text_size(text, s)
            pixel_text(img, text, x + (pw - w) // 2, yy, s, col, off=max(2, s // 2))
        x += pw + gap
    label_band(img, 'PLANKS, A TRIPWIRE HOOK AND...', 96, 8, WHITE)
    save(img, 'gallery-09-recipe.png')


# 4. avatar: the pack's own picture (the owner's choice, 2026-12-21), so the page and the game's pack list show the same.
# Cut out 1:1, not scaled: its drawn "pixels" are about 6.5 px wide and any scaling blurs them.
def avatar():
    save(load(PACK_ICON).crop((56, 49, 456, 449)), 'avatar-400x400.png')


# 5. MCPEDL banner 720x340: three chests, one of them open wide, and the title
def banner():
    src = load(NEW / 'banner_three.png')
    img = src.crop((280, 210, 2120, 1079)).resize((720, 340), Image.LANCZOS).convert('RGBA')
    shade = Image.new('RGBA', img.size, (0, 0, 0, 0))
    for yy in range(180, 340):
        a = int(190 * (yy - 180) / 160)
        for xx in range(720):
            shade.putpixel((xx, yy), (0, 0, 0, a))
    img = Image.alpha_composite(img, shade)
    label_band(img, 'PRANK CHEST', 214, 7, WHITE)
    label_band(img, 'ONE OF THEM BITES', 286, 5, YELLOW)
    save(img, 'mcpedl-banner-720x340.png')


if __name__ == '__main__':
    ALL = {f.__name__: f for f in (cover, chomper, eye, row, shuffler, pages, recipes, avatar, banner)}
    for name in sys.argv[1:] or ALL:
        ALL[name]()

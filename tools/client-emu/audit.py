#!/usr/bin/env python3
"""Triage retail P-Book PNGs with Vision OCR before any goldens exist."""
import argparse
from difflib import SequenceMatcher
from itertools import groupby
import json
from pathlib import Path
import re
import subprocess

from PIL import Image, ImageChops, ImageStat

from capture import language, normalize, walk

TITLES = {page: title for _, page, title, _ in walk()}
TITLES.update({"inspect": "inspect.title", "delay.custom.invalid": "delay.custom.title"})
REQUIRED = (set(TITLES) - {"delay.custom.invalid"}) | {"read", "welcome"}
# API35, 2400×1080, retail 1.26.70.3 and the observed touch GUI scale.
VIEWPORT = (676, 156, 1724, 997)


def near(color, target, tolerance):
    return max(abs(a - b) for a, b in zip(color, target)) <= tolerance


def action_layout(image):
    if image.size != (2400, 1080):
        return False
    # Both the light panel frame and its dark scroll well must be visible.
    pixels = image.load()
    return all(near(pixels[x, y], (198, 198, 198), 8)
               for x, y in ((669, 500), (670, 950), (700, 140))) and max(pixels[691, 161]) < 100


def button_rows(image):
    pixels = image.load()

    def is_button(y):
        colors = [pixels[x, y] for x in (925, 970, 1595, 1660)]
        return sum(near(c, (198, 198, 198), 6) or near(c, (33, 131, 6), 6) for c in colors) >= 3

    rows = []
    for is_row, ys in groupby(range(VIEWPORT[1], VIEWPORT[3]), is_button):
        band = list(ys)
        if not is_row or not 128 <= len(band) <= 148:
            continue
        # Contrast with the exposed strip of darkened world left of the icon at this y.
        # Thin white arrow art has ~0.11 foreground fraction on the calibration frame.
        different = total = 0
        for y in band[6:-6:4]:
            for x in range(714, 869, 4):
                different += not near(pixels[x, y], pixels[693, y], 45)
                total += 1
        rows.append({"top": band[0], "bottom": band[-1],
                     "iconForegroundFraction": round(different / total, 3),
                     "possibleBlankIcon": different / total < .025})
    return rows


def inside(line, rect):
    x, y, w, h = line["rect"]
    left, top, right, bottom = rect
    return left <= x + w / 2 <= right and top <= y + h / 2 <= bottom


def score(expected, observed):
    # Similarity is OCR evidence only. Keep the original label beside it for inspection.
    return round(SequenceMatcher(None, normalize(expected), normalize(observed)).ratio(), 3)


def compare_chests(folder):
    # Both screenshots have the same orientation and an empty fourth slot selected.
    # Compare the block interior and both adjacent hotbar slots in the same frame.
    def compare(first, second):
        delta = ImageChops.difference(first, second)
        return {"size": first.size, "meanAbsoluteRGB": [round(v, 4) for v in ImageStat.Stat(delta).mean]}

    with Image.open(folder / "prank.placed.png") as left, Image.open(folder / "vanilla.placed.png") as right:
        if left.size != (2400, 1080) or right.size != left.size:
            raise ValueError("Chest comparison requires the calibrated API35 layout")
        prank, vanilla = left.convert("RGB"), right.convert("RGB")
    block = (1075, 280, 1325, 555)
    return {"placed": compare(prank.crop(block), vanilla.crop(block)),
            "hotbar": compare(prank.crop((810, 978, 890, 1058)), prank.crop((910, 978, 990, 1058)))}


def audit_frame(vision, path, locale, page, strings):
    ocr = subprocess.run([vision, "ocr", path, locale], capture_output=True, check=True,
                         text=True, timeout=180)
    lines = json.loads(ocr.stdout)["lines"]
    text = " ".join(line["text"] for line in lines)
    # Vision dropped the first dot of prankchest.item.prank_chest in the RU give receipt.
    raw = re.search(r"prankchest\s*(?:[.．]|item[.．])", text, re.IGNORECASE) is not None
    result = {"file": path.name, "page": page, "ocrLines": len(lines), "rawKeyDetected": raw}
    with Image.open(path) as source:
        image = source.convert("RGB")
    width, height = image.size
    result["size"] = list(image.size)
    region = None
    if page == "read":
        region = (width * .40, height * .70, width * .60, height * .85)
        expected = "Читать" if locale == "ru_RU" else "Read"
    if page in TITLES:
        expected = strings[TITLES[page]]
        # Short modals can move the title into the middle of the screen.
        region = (width * .30, 0, width * .70, height * .5)
    if region:
        labels = [line["text"] for line in lines if inside(line, region)]
        observed = max(labels, key=lambda label: score(expected, label), default="")
        result["ocrLabel"] = {"expected": expected, "observed": observed,
                              "similarity": score(expected, observed)}
    if page == "welcome":
        # Restrict chat evidence to the distinctive tail. Avoid exporting names from the HUD.
        marker = strings["book.welcome"].rsplit(".", 2)[-2].strip()
        result["welcomeTail"] = marker
        result["welcomeTailRecognized"] = normalize(marker) in normalize(text)

    if page in TITLES:
        panel_lines = [line for line in lines if inside(line, (width*.26, 0, width*.74, height*.94))]
        panel_text = " ".join(line["text"] for line in panel_lines)
        result["recognizedCyrillicLetters"] = len(re.findall(r"[А-Яа-яЁё]", panel_text))
        result["recognizedLatinLetters"] = len(re.findall(r"[A-Za-z]", panel_text))
        if page not in {"reset", "delay.custom", "delay.custom.invalid"} and action_layout(image):
            result["buttonRows"] = button_rows(image)
            left, top, right, bottom = VIEWPORT
            # A line within a few pixels of the side may be clipped. A scroll-edge fragment
            # needs its adjoining viewport for review.
            body = [l["rect"] for l in lines if inside(l, VIEWPORT)]
            result["nearHorizontalEdge"] = [r for r in body if r[0] <= left+5 or r[0]+r[2] >= right-5]
            result["nearScrollEdge"] = [r for r in body if r[1] <= top+4 or r[1]+r[3] >= bottom-4]
    return result


def audit_locale(root, locale, vision):
    folder = root / locale
    result = {"locale": locale, "errors": [], "frames": []}
    strings = language(locale)
    try:
        manifest = json.loads((folder / "manifest.json").read_text())
        if manifest["locale"] != locale:
            raise ValueError("Manifest locale differs from its directory")
        result["captureComplete"] = manifest.get("complete", False)
        seen = set()
        for record in manifest["frames"]:
            name = record["file"]
            if Path(name).name != name or not name.endswith(".png") or name in seen:
                raise ValueError(f"Expected distinct local PNG filenames, found {name!r}")
            seen.add(name)
            try:
                frame = audit_frame(vision, folder / name, locale, record["page"], strings)
                if "size" in manifest and frame["size"] != manifest["size"]:
                    result["errors"].append(f"{name}: size differs from the manifest")
                result["frames"].append(frame)
            except (OSError, ValueError, subprocess.SubprocessError) as exc:
                result["errors"].append(f"{name}: {exc}")
        if "prank.placed.png" in seen and "vanilla.placed.png" in seen:
            result["chestComparison"] = compare_chests(folder)
    except (OSError, ValueError, KeyError, TypeError) as exc:
        result["errors"].append(str(exc))
    frames = result["frames"]
    result["missingPages"] = sorted(REQUIRED - {f["page"] for f in frames})
    result["frameCount"] = len(frames)
    result["rawKeyFrames"] = sum(f["rawKeyDetected"] for f in frames)
    result["sampledButtonRows"] = sum(len(f.get("buttonRows", [])) for f in frames)
    result["possibleBlankIcons"] = sum(b["possibleBlankIcon"] for f in frames for b in f.get("buttonRows", []))
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--vision", type=Path, required=True)
    parser.add_argument("--captures", type=Path, required=True)
    args = parser.parse_args()
    locales = [audit_locale(args.captures, locale, args.vision) for locale in ("en_US", "ru_RU")]
    print(json.dumps({"baseline": "unreviewed", "locales": locales}, ensure_ascii=False, indent=2))
    if any(r["rawKeyFrames"] or r["possibleBlankIcons"] for r in locales):
        return 1
    if any(r["errors"] or r["missingPages"] or not r.get("captureComplete") for r in locales):
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Offline fixtures for selftest.sh. All images, manifests and references are synthetic."""
import json
import shutil
import subprocess
import sys
from pathlib import Path

from capture import normalize

work = Path(sys.argv[1])
vision = work / "vision"
captures = work / "captures"
refs = work / "references"
pages = ("welcome read main worse bite shuffle how1 how2 how3 wbw wbw.ingots wbw.ores wbw.blocks wbw.food "
         "wbw.tools wbw.armor wbw.horse wbw.stone wbw.other safe tips settings reset version "
         "delay delay.custom delay.custom.invalid inspect prank.placed vanilla.placed").split()


def write(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")


def check(cmd, expected):
    proc = subprocess.run(cmd, text=True, capture_output=True, timeout=300)
    data = json.loads(proc.stdout)
    if (proc.returncode, data["status"]) != expected:
        raise AssertionError(f"Expected {expected}, got {proc.returncode}: {proc.stdout} {proc.stderr}")
    return data


def image(label, color, path):
    svg = work / "fixture.svg"
    svg.write_text(f"""<svg xmlns="http://www.w3.org/2000/svg" width="600" height="160">
    <rect width="600" height="160" fill="white"/>
    <text x="45" y="75" font-family="Helvetica" font-size="36">{label}</text>
    <rect x="40" y="105" width="40" height="40" fill="{color}"/></svg>""", encoding="utf-8")
    subprocess.run(["sips", "-s", "format", "png", svg, "--out", path], check=True,
                   stdout=subprocess.DEVNULL)


def spec(locale, page, names):
    if page in ("prank.placed", "vanilla.placed"):
        return {"page": page, "locale": locale, "reviewed": True, "frames": [
            {"name": name, "image": name, "golden": name, "imageOnly": True,
             "form": [40, 105, 40, 40], "icons": [], "maxFormDifference": 0.01,
             "maxIconDifference": 0.02} for name in names]}
    # Match the same Russian pixels against BOTH spellings, regardless of which Vision returns.
    text = "Read the guide"
    if locale == "ru_RU":
        text = "§aР‑книга" if page == "main" else "P-книга"
    return {"page": page, "locale": locale, "reviewed": True, "frames": [
        {"name": name, "image": name, "golden": name, "form": [0, 0, 600, 160],
         "textArea": [20, 20, 530, 75], "expectedText": [text],
         "icons": [{"name": "square", "rect": [40, 105, 40, 40]}],
         "maxFormDifference": 0.01, "maxIconDifference": 0.02} for name in names]}


def prepare(locale, label):
    actual, reference = captures / locale, refs / locale
    actual.mkdir(parents=True)
    (reference / "images").mkdir(parents=True)
    base = work / f"{locale}.png"
    image(label, "red", base)
    block = work / f"{locale}-block.png"
    image("", "red", block)
    metadata = {"locale": locale, "versionName": "fixture.1", "versionCode": "1",
                "size": [600, 160], "profile": "synthetic"}
    write(reference / "profile.json", metadata)
    frames = []
    for page in pages:
        names = [f"{page}.png"]
        if page == "tips":
            names.append("tips.01.png")
        for name in names:
            source = block if page.endswith(".placed") else base
            shutil.copyfile(source, actual / name)
            shutil.copyfile(source, reference / "images" / name)
            frames.append({"page": page, "file": name})
        write(reference / f"{page}.json", spec(locale, page, names))
    write(actual / "manifest.json", dict(metadata, complete=True, frames=frames))


prepare("ru_RU", "P-книга")
prepare("en_US", "Read the guide")
assert normalize("§aР‑книга") == normalize("P-книга") == "p книга"
verify = [sys.executable, "-B", "verify.py", "--captures", captures, "--references", refs,
          "--vision", vision]
good = check(verify, (0, "pass"))
assert all(set(row["pages"]) == set(pages) for row in good["locales"])
print("PASS two locales, all required pages, multiple scroll positions, Russian book spelling", flush=True)

# Direct checker exercises independent faults in a single generated frame.
actual, reference = captures / "en_US", refs / "en_US"
block_spec = reference / "prank.placed.json"
check_block = [vision, "check", block_spec, actual, reference / "images"]
image("", "white", actual / "prank.placed.png")
assert "Golden mismatch: form" in check(check_block, (1, "fail"))["frames"][0]["failures"]
invalid = json.loads(block_spec.read_text())
invalid["page"] = "read"
write(block_spec, invalid)
assert check(check_block, (2, "incomplete"))["frames"][0]["incomplete"]
invalid["page"] = "prank.placed"
del invalid["frames"][0]["imageOnly"]
write(block_spec, invalid)
assert check(check_block, (2, "incomplete"))["frames"][0]["incomplete"]
print("PASS changed chest pixels, image-only HUD rejected, explicit opt-in required")

page = spec("en_US", "main", ["main.png"])
check_page = [vision, "check", reference / "main.json", actual, reference / "images"]
image("prankchest.missing", "white", actual / "main.png")
page["frames"][0]["textArea"] = [70, 20, 480, 75]
write(reference / "main.json", page)
result = check(check_page, (1, "fail"))["frames"][0]["failures"]
for error in ("Visible raw localization key", "Expected visible text missing",
              "Text crosses reviewed bounds", "Golden mismatch: square"):
    assert any(item.startswith(error) for item in result), (error, result)
print("PASS planted raw key, missing words, crossing bounds and removed icon")

image("prankchestitem.prank_chest", "red", actual / "main.png")
result = check(check_page, (1, "fail"))["frames"][0]["failures"]
assert "Visible raw localization key" in result
print("PASS raw item key when OCR drops the first dot")

page = spec("en_US", "main", ["main.png"])
page["reviewed"] = False
write(reference / "main.json", page)
shutil.copyfile(reference / "images/main.png", actual / "main.png")
assert check(check_page, (2, "incomplete"))["incomplete"]
page["reviewed"] = True
write(reference / "main.json", page)
assert check(check_page[:-1] + [actual], (2, "incomplete"))["frames"][0]["incomplete"]
(reference / "images/main.png").unlink()
assert check(check_page, (2, "incomplete"))["frames"][0]["incomplete"]
print("PASS unreviewed, self-referential and missing golden")

# Exercise manifest validation using only the affected pages.
manifest = json.loads((actual / "manifest.json").read_text())
manifest["frames"] = [f for f in manifest["frames"] if f["file"] == "tips.png"]
write(actual / "manifest.json", manifest)
russian = captures / "ru_RU/manifest.json"
manifest = json.loads(russian.read_text())
manifest["versionName"] = "different"
write(russian, manifest)
result = check(verify, (2, "incomplete"))["locales"]
assert "Profile mismatch or missing value: versionName" in result[0]["incomplete"]
assert "Missing capture: delay.custom.invalid" in result[1]["incomplete"]
assert "Recorded and reviewed viewports differ: tips" in result[1]["incomplete"]
russian.unlink()
assert check(verify, (2, "incomplete"))["locales"][0]["incomplete"]
print("PASS missing error page, missing scroll view, version mismatch and absent manifest")

# A detected visual failure must survive unrelated missing evidence.
image("Read the guide", "red", reference / "images/main.png")
image("Read the guide", "white", actual / "main.png")
manifest = json.loads((actual / "manifest.json").read_text())
manifest["frames"] = [{"page": "main", "file": "main.png"}]
write(actual / "manifest.json", manifest)
rows = check(verify, (1, "fail"))["locales"]
assert "Golden mismatch: square" in rows[1]["pages"]["main"]["frames"][0]["failures"]
print("PASS verify.py propagates an image failure alongside incomplete coverage")

#!/usr/bin/env python3
"""Walk the retail Android P-Book using adb touch input and Vision OCR."""
import argparse
import json
import re
import shutil
import subprocess
import sys
import time
import unicodedata
from pathlib import Path

PACKAGE = "com.mojang.minecraftpe"
TEXTS = Path(__file__).resolve().parents[2] / "src/resource_pack/texts"
SECTIONS = "ingots ores blocks food tools armor horse stone other".split()
BACK = "book.btn.back"
NEXT = "book.btn.next"


def normalize(s):
    # Minecraft's pixel font makes the Latin P in Russian P-книга look Cyrillic.
    s = unicodedata.normalize("NFKC", re.sub(r"§.", "", s)).casefold().replace("ё", "е")
    s = re.sub(r"\bр(?=[-‐‑–]книга)", "p", s)
    return " ".join(re.findall(r"[^\W_]+", s))


def language(locale):
    values = {}
    for line in (TEXTS / f"{locale}.lang").read_text().splitlines():
        if line.startswith("prankchest."):
            key, value = line.split("=", 1)
            values[key.removeprefix("prankchest.")] = value
    return values


def walk():
    # (button on previous form, destination, title key, optional distinct body key).
    yield None, "main", "book.title", "book.intro"
    yield "book.btn.how", "how1", "how.title", "how.1.craft"
    yield NEXT, "how2", "how.title", "how.2.delay"
    yield NEXT, "how3", "how.title", "how.3.double"
    yield BACK, "how2", "how.title", "how.2.delay"
    yield BACK, "how1", "how.title", "how.1.craft"
    yield BACK, "main", "book.title", "book.intro"
    yield "book.btn.wbw", "wbw", "wbw.title", "wbw.intro"
    for section in SECTIONS:
        key = f"wbw.{section}"
        yield key, key, key, None
        yield BACK, "wbw", "wbw.title", "wbw.intro"
    yield BACK, "main", "book.title", "book.intro"
    for page, body in [("safe", "safe.shulker"), ("tips", "tips.members")]:
        yield f"book.btn.{page}", page, f"{page}.title", body
        yield BACK, "main", "book.title", "book.intro"
    yield "book.btn.settings", "settings", "settings.title", "settings.body"
    yield "settings.btn.reset", "reset", "settings.reset.title", "settings.reset.body"
    yield "settings.reset.no", "settings", "settings.title", "settings.body"
    yield "book.btn.delay", "delay", "delay.title", "delay.body"
    yield "delay.custom", "delay.custom", "delay.custom.title", "delay.custom.label"


def center(line):
    x, y, w, h = line["rect"]
    return x + w // 2, y + h // 2


def within(line, box):
    if box is None:
        return True
    x, y, w, h = box
    cx, cy = center(line)
    return x <= cx < x + w and y <= cy < y + h


class Capture:
    def __init__(self, args, profile):
        self.args = args
        self.profile = profile
        self.strings = language(args.locale)
        self.page = ""
        self.seen = set()
        self.current = args.out / "last.png"
        self.manifest = {"locale": args.locale, "profile": profile["id"], "size": profile["size"],
                         "complete": False, "walkComplete": False, "frames": []}

    def adb(self, *args, binary=False):
        result = subprocess.run([self.args.adb, "-s", self.args.serial, *args],
                                check=True, capture_output=True, timeout=30)
        return result.stdout if binary else result.stdout.decode().strip()

    def launch(self):
        installed = self.adb("shell", "dumpsys", "package", PACKAGE)
        name = re.search(r"\bversionName=(\S+)", installed)
        code = re.search(r"\bversionCode=(\d+)", installed)
        if not name or not code:
            raise ValueError("Retail Minecraft must be installed by the owner through Play.")
        self.manifest.update(versionName=name[1], versionCode=code[1])
        if name[1] != self.profile["version_name"]:
            raise ValueError(f"Installed versionName {name[1]} differs from profile; check BDS and calibration.")
        intent = ["-a", "android.intent.action.MAIN", "-c", "android.intent.category.LAUNCHER", "-p", PACKAGE]
        self.adb("shell", "am", "start", "-W", *intent)

    def observe(self):
        focus = self.adb("shell", "dumpsys window | grep 'mCurrentFocus=' || true")
        active = [line for line in focus.splitlines() if "mCurrentFocus=" in line]
        if not active:
            # Some releases expose the resumed activity instead.
            focus = self.adb("shell", "dumpsys", "activity", "activities")
            active = [line for line in focus.splitlines()
                      if re.search(r'\b(?:topResumedActivity|mResumedActivity)\s*[:=]', line)]
        if not any(PACKAGE + "/" in line for line in active):
            raise ValueError("Minecraft lost foreground. Owner handles sign-in and system dialogs.")
        image = self.adb("exec-out", "screencap", "-p", binary=True)
        if not image.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("adb screencap returned no PNG.")
        self.current.write_bytes(image)
        result = subprocess.run([self.args.vision, "ocr", str(self.current), self.args.locale],
                                capture_output=True, text=True, check=True, timeout=180)
        frame = json.loads(result.stdout)
        if [frame["width"], frame["height"]] != self.profile["size"]:
            raise ValueError("Screen size/orientation differs from the calibrated profile.")
        return frame["lines"]

    def box(self, kind):
        local = self.profile.get("overrides", {}).get(self.page, {})
        return local[kind] if kind in local else self.profile[kind]

    def wait(self, match, why):
        deadline = time.monotonic() + self.args.timeout
        while time.monotonic() < deadline:
            found = match(self.observe())
            if found:
                return found
            time.sleep(.3)
        raise ValueError(f"Timed out waiting for {why}. Last Minecraft frame in {self.current}.")

    def save(self, page, view=0):
        stem = page if view == 0 else f"{page}.{view:02d}"
        filename = stem + ".png"
        shutil.copyfile(self.current, self.args.out / filename)
        self.manifest["frames"].append({"page": page, "view": view, "file": filename})
        self.write_manifest()

    def write_manifest(self):
        staged = self.args.out / ".manifest.tmp"
        staged.write_text(json.dumps(self.manifest, indent=2) + "\n")
        staged.replace(self.args.out / "manifest.json")

    @staticmethod
    def label(lines, text, box=None, prefix=False):
        needle = normalize(text)
        matches = []
        for line in lines:
            label = normalize(line["text"])
            if within(line, box) and (needle == label or (prefix and label.startswith(needle + " "))):
                matches.append(line)
        if len(matches) == 1:
            return matches[0]
        return None

    def tap(self, point):
        self.adb("shell", "input", "touchscreen", "tap", *map(str, point))

    def actions(self, actions):
        # Private calibration, e.g. locale selection / saved external server / RP prompt.
        for action in actions:
            line = self.wait(lambda ls: self.label(ls, action["label"], action.get("box")),
                             repr(action["label"]))
            if action.get("back"):
                self.adb("shell", "input", "keyevent", "KEYCODE_BACK")
            elif "swipe" in action:
                self.adb("shell", "input", "touchscreen", "swipe", *map(str, action["swipe"]), "600")
            else:
                self.tap(center(line))

    def signature(self, lines):
        return tuple(sorted((normalize(l["text"]), center(l)[1] // 4) for l in lines
                            if within(l, self.box("scroll")) and normalize(l["text"])))

    def swipe(self, down):
        x, y, w, h = self.box("scroll")
        cx = x + w // 2
        first, second = y + h * 7 // 10, y + h * 3 // 10
        if not down:
            first, second = second, first
        self.adb("shell", "input", "touchscreen", "swipe", str(cx), str(first), str(cx), str(second), "600")
        # Require two equal OCR positions after the motion has had time to start.
        time.sleep(.3)
        old = None

        def settled(lines):
            nonlocal old
            current = self.signature(lines)
            if current and current == old:
                return lines
            old = current
            return None

        return self.wait(settled, f"scrolling on {self.page} to settle")

    def scan(self, lines, find_button=None, prefix=False):
        last = self.signature(lines)
        if not last:
            raise ValueError(f"No OCR text in calibrated scroll pane of {self.page}.")
        for i in range(17):
            if find_button:
                match = self.label(lines, find_button, self.box("scroll"), prefix)
                if match:
                    self.tap(center(match))
                    return
            elif i:
                self.save(self.page, i)
            lines = self.swipe(True)
            signature = self.signature(lines)
            if signature == last:
                if find_button:
                    raise ValueError(f"Button {find_button!r} absent or ambiguous on {self.page}.")
                # Restore start for the next button, verifying the return to the upper limit.
                for _ in range(17):
                    lines = self.swipe(False)
                    current = self.signature(lines)
                    if current == signature:
                        return
                    signature = current
                break
            last = signature
        raise ValueError(f"No scroll limit found on {self.page}; check calibrated region.")

    def page_state(self, title_key, body_key, previous=None):
        part = normalize(self.strings[body_key]).split()[:3] if body_key else []
        title = self.strings[title_key]
        def match(lines):
            if previous and previous[0] != title and self.label(lines, *previous):
                return None
            if self.label(lines, title, self.box("title")):
                text = " ".join(normalize(l["text"]) for l in lines if within(l, self.box("scroll")))
                if not part or " ".join(part) in text:
                    return lines
            return None
        return self.wait(match, f"the title and body of {self.page}")

    def run(self):
        self.launch()
        self.actions(self.profile["join"])
        receipt = self.profile.get("receipt", "welcome")
        short = self.strings["book.got"].split("§r ")[-1]
        if receipt == "welcome":
            # The command grant shares the first words. Require the distinctive explanation.
            welcome = self.strings["book.welcome"].split("§r ")[-1].split(".")[0]
            self.wait(lambda ls: normalize(welcome) in " ".join(normalize(l["text"]) for l in ls),
                      "the explanatory first-operator welcome in chat")
        else:
            self.wait(lambda ls: any(normalize(l["text"]).endswith(normalize(short))
                                     and l["text"].rstrip().endswith(".") for l in ls),
                      "the shorter repeat book grant in chat")
        self.manifest["receipt"] = receipt
        self.save(receipt)
        self.tap(self.profile["book_slot"])
        read = "Читать" if self.args.locale == "ru_RU" else "Read"
        button = self.wait(lambda ls: self.label(ls, read, self.profile.get("read_box")), repr(read))
        self.save("read")
        self.tap(center(button))

        previous = None
        for key, page, title, body in walk():
            if key:
                prefix, placeholder, _ = self.strings[key].partition("%s")
                self.scan(self.observe(), prefix, bool(placeholder))
            self.page = page
            lines = self.page_state(title, body, previous)
            if page not in self.seen:
                self.save(page)
                if page not in ("reset", "delay.custom"):
                    self.scan(lines)
                self.seen.add(page)
            previous = (self.strings[title], self.box("title"))
        if "custom_invalid" in self.profile:
            custom = self.profile["custom_invalid"]
            self.tap(custom["field"])
            self.adb("shell", "input", "text", "qaerror")
            self.wait(lambda ls: any("qaerror" in l["text"].casefold() and within(l, custom["box"]) for l in ls),
                      "the invalid text inside the custom input")
            self.actions(custom["submit"])
            self.page = "delay.custom.invalid"
            self.page_state("delay.custom.title", "delay.error.format")
            self.save(self.page)
            self.seen.add(self.page)
        # Cancel the custom form, preserving the scene's configured delay.
        self.adb("shell", "input", "keyevent", "KEYCODE_BACK")
        for page, title, body in [("delay", "delay.title", "delay.body"),
                                  ("settings", "settings.title", "settings.body"),
                                  ("main", "book.title", "book.intro")]:
            self.page = page
            lines = self.page_state(title, body, previous)
            previous = (self.strings[title], self.box("title"))
            if page != "main":
                self.scan(lines, self.strings[BACK])
        self.adb("shell", "input", "keyevent", "KEYCODE_BACK")
        self.wait(lambda ls: self.label(ls, read, self.profile.get("read_box")), repr(read))
        if "inspect_target" in self.profile:
            self.tap(self.profile["inspect_target"])
            self.page = "inspect"
            lines = self.page_state("inspect.title", None)
            self.save("inspect")
            self.scan(lines)
            self.adb("shell", "input", "keyevent", "KEYCODE_BACK")
            self.wait(lambda ls: self.label(ls, read, self.profile.get("read_box")), repr(read))
        self.actions(self.profile.get("leave", []))
        self.manifest["coverage"] = sorted(self.seen | ({"inspect"} if "inspect_target" in self.profile else set()))
        self.manifest["walkComplete"] = True
        self.manifest["complete"] = receipt == "welcome" and "inspect_target" in self.profile


def validate_profile(profile):
    width, height = profile["size"]
    if not isinstance(profile["id"], str) or not profile["id"].strip():
        raise ValueError("Supply a nonempty calibrated profile ID.")
    if profile.get("receipt", "welcome") not in ("welcome", "given"):
        raise ValueError("receipt must be welcome or given.")

    def point(values):
        x, y = values
        if not (0 <= x < width and 0 <= y < height):
            raise ValueError(f"Point outside calibrated frame: {values}")

    def box(values):
        x, y, w, h = values
        if min(w, h) < 1:
            raise ValueError(f"Empty calibration box: {values}")
        point([x, y])
        point([x + w - 1, y + h - 1])

    for field in ("book_slot", "inspect_target"):
        if field in profile:
            point(profile[field])
    for field in ("title", "scroll"):
        box(profile[field])
    if "read_box" in profile:
        box(profile["read_box"])
    for override in profile.get("overrides", {}).values():
        for field in ("title", "scroll"):
            if field in override:
                box(override[field])
    if not profile["join"]:
        raise ValueError("Calibrate the visible steps for joining the saved server.")
    custom = profile.get("custom_invalid", {})
    if "custom_invalid" in profile:
        point(custom["field"])
        box(custom["box"])
        if not custom["submit"]:
            raise ValueError("Set the guarded submit action for the invalid input.")
    for action in profile["join"] + profile.get("leave", []) + custom.get("submit", []):
        if not normalize(action["label"]):
            raise ValueError("A navigation action must identify a visible label.")
        if "box" in action:
            box(action["box"])
        if "swipe" in action:
            point(action["swipe"][:2])
            point(action["swipe"][2:])


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--adb", default="adb")
    p.add_argument("--serial", required=True, help="dedicated Android emulator serial, e.g. emulator-5554")
    p.add_argument("--vision", required=True, help="compiled vision.swift executable")
    p.add_argument("--locale", required=True, choices=["ru_RU", "en_US"])
    p.add_argument("--profile", type=Path, required=True)
    p.add_argument("--out", type=Path, required=True, help="new private directory, one run per locale")
    p.add_argument("--timeout", type=int, default=45, help="seconds per visible state")
    args = p.parse_args()
    if not re.fullmatch(r"emulator-\d+", args.serial) or args.timeout < 1:
        p.error("Use the dedicated emulator serial and a positive timeout.")
    try:
        profile = json.loads(args.profile.read_text())
        validate_profile(profile)
    except (OSError, KeyError, ValueError, TypeError) as exc:
        p.error(f"Invalid calibration profile: {exc}")
    try:
        args.out.mkdir(parents=True, mode=0o700)
    except OSError as exc:
        p.error(f"A fresh writable output directory is required: {exc}")
    capture = Capture(args, profile)
    capture.write_manifest()
    try:
        capture.run()
        capture.current.unlink(missing_ok=True)
    except (ValueError, KeyError, OSError, subprocess.SubprocessError) as exc:
        capture.manifest["error"] = str(exc)
        print(f"Capture stopped: {exc}", file=sys.stderr)
        return 1
    finally:
        capture.write_manifest()
    print(f"{len(capture.manifest['frames'])} retail frames in {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

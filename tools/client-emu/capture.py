#!/usr/bin/env python3
"""Walk the retail Android P-Book using adb touch input and Vision OCR."""
import argparse
import ipaddress
import json
import re
import shutil
import subprocess
import sys
import time
import unicodedata
from difflib import SequenceMatcher
from pathlib import Path

PACKAGE = "com.mojang.minecraftpe"
TEXTS = Path(__file__).resolve().parents[2] / "src/resource_pack/texts"
SECTIONS = "ingots ores blocks food tools armor horse stone other".split()
BACK = "book.btn.back"
NEXT = "book.btn.next"


def normalize(s):
    # Minecraft's pixel font makes the Latin P in Russian P-книга look Cyrillic.
    s = unicodedata.normalize("NFKC", re.sub(r"§.", "", s)).casefold().replace("ё", "е")
    s = re.sub(r"\bр(?=[-‐‑–](?:книга|сундук|кусака|путаник))", "p", s)
    return " ".join(re.findall(r"[^\W_]+", s))


def navigation_text(text):
    # Vision mixes the alphabets even within a single word in the pixel font.
    # Keep this tolerance out of the independent verification of expected text.
    return normalize(text).translate(str.maketrans("аесорхуктмв", "aecopxyktmb")).replace(" ", "")


def similar(expected, observed, minimum=.76):
    return SequenceMatcher(None, navigation_text(expected), navigation_text(observed)).ratio() >= minimum


def same_number(expected, observed):
    # Digits come out right where the word before them doesn't: «Версия 0.6.0» was read as "Беромя 0.6.0".
    wanted, seen = (re.sub(r"\D", "", text) for text in (expected, observed))
    return len(wanted) >= 3 and wanted == seen and similar(expected, observed, .5)


def language(locale):
    values = {}
    for line in (TEXTS / f"{locale}.lang").read_text().splitlines():
        if line.startswith(("prankchest.", "P-")):  # P-…: the names of the items
            key, value = line.split("=", 1)
            values[key.removeprefix("prankchest.")] = value
    version = ".".join(map(str, json.loads((TEXTS.parent / "manifest.json").read_text())["header"]["version"]))
    for key in ("version.title", "version.works"):
        values[key] = values[key].replace("%s", version)
    values["book.title"] += f" {version}"  # the first page says which version is running (book.js)
    values["settings.reset.values"] = values["settings.reset.values"].replace("%s", values["time.s"].replace("%s", "50"))
    return values


def walk():
    # (button on previous form, destination, title key, optional distinct body key).
    main = "main", "book.title", "book.three"
    worse = "worse", "P-Chest", "book.intro"
    yield None, *main
    for page, name, body in [("bite", "P-Chomper", "chomper.bites"), ("shuffle", "P-Shuffler", "shuffler.what")]:
        yield name, page, name, body
        yield BACK, *main
    yield "P-Chest", *worse
    yield "book.btn.how", "how1", "how.title", "how.1.craft"
    yield NEXT, "how2", "how.title", "how.2.worse"
    yield NEXT, "how3", "how.title", "how.3.joined"
    yield BACK, "how2", "how.title", "how.2.worse"
    yield BACK, "how1", "how.title", "how.1.craft"
    yield BACK, *worse
    yield "book.btn.wbw", "wbw", "wbw.title", "wbw.intro"
    for section in SECTIONS:
        key = f"wbw.{section}"
        yield key, key, key, None
        yield BACK, "wbw", "wbw.title", "wbw.intro"
    yield BACK, *worse
    yield "book.btn.safe", "safe", "safe.title", "safe.shulker"
    yield BACK, *worse
    yield BACK, *main
    yield "book.btn.tips", "tips", "tips.title", "tips.members"
    yield BACK, *main
    settings = "settings", "settings.title", "settings.about"
    yield "book.btn.settings", *settings
    yield "settings.btn.reset", "reset", "settings.reset.title", "settings.reset.values"
    yield "settings.reset.no", *settings
    yield "version.title", "version", "version.title", "version.where"
    yield BACK, *settings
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
        if PACKAGE + "/" in self.adb("shell", "dumpsys window | grep 'mCurrentFocus=' || true"):
            return
        intent = ["-a", "android.intent.action.MAIN", "-c", "android.intent.category.LAUNCHER",
                  "-n", PACKAGE + "/.MainActivity"]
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
        print(f"Captured {filename}", flush=True)

    def write_manifest(self):
        staged = self.args.out / ".manifest.tmp"
        staged.write_text(json.dumps(self.manifest, indent=2) + "\n")
        staged.replace(self.args.out / "manifest.json")

    def label(self, lines, text, box=None, prefix=False):
        needle = normalize(text)
        matches = []
        for line in lines:
            label = normalize(line["text"])
            if not within(line, box):
                continue
            if needle == label or (prefix and label.startswith(needle + " ")):
                matches.append(line)
            elif self.profile.get("pixel_font") and not needle.isdigit():
                candidate = label.split()[0] if prefix and label else label
                if (similar(needle, candidate, .75) or same_number(needle, candidate)
                        or label in map(normalize, self.profile.get("aliases", {}).get(text, []))):
                    matches.append(line)
        if len(matches) == 1:
            return matches[0]
        return None

    def tap(self, point):
        if "press_ms" in self.profile:
            self.adb("shell", "input", "touchscreen", "swipe", *map(str, point + point),
                     str(self.profile["press_ms"]))
            time.sleep(.85)
        else:
            self.adb("shell", "input", "touchscreen", "tap", *map(str, point))

    def actions(self, actions):
        # Private calibration, e.g. locale selection / saved external server / RP prompt.
        for action in actions:
            def ready(lines):
                for guard in action.get("require", []):
                    if not self.label(lines, guard["label"], guard["box"]):
                        return None
                return self.label(lines, action["label"], action.get("box"))
            line = self.wait(ready, repr(action["label"]))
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

    def section_button(self, lines, label):
        # Short labels such as Ores can be unreadable to OCR. Two recognized
        # siblings must agree on the visible row, including after a scroll.
        labels = [self.strings[f"wbw.{key}"] for key in SECTIONS] + [self.strings[BACK]]
        target = labels.index(label)
        estimates = []
        for index, sibling in enumerate(labels):
            match = self.label(lines, sibling, self.box("scroll"))
            if match:
                x, y = center(match)
                if abs(x - 1280) < 50:
                    estimates.append(y + (target - index) * 160)
        if len(estimates) >= 2 and max(estimates) - min(estimates) < 25:
            return 1280, round(sum(estimates) / len(estimates))
        return None

    def tap_visible_row(self, lines, find_button, prefix):
        # The operator route visits the last row on its way back through each
        # menu. Retain the first frame at each swipe depth on repeat visits.
        box = self.box("scroll")
        for view in range(17):
            if view and not any(f["page"] == self.page and f["view"] == view
                                for f in self.manifest["frames"]):
                self.save(self.page, view)
            button = self.label(lines, find_button, box, prefix)
            point = center(button) if button else None
            if self.page == "wbw" and not point:
                point = self.section_button(lines, find_button)
            if point and box[1] + 60 <= point[1] <= box[1] + box[3] - 60:
                self.tap(point)
                return
            if self.page == "reset":
                break
            self.adb("shell", "input", "touchscreen", "swipe", *map(str, self.profile["form_swipe"]))
            time.sleep(.6)
            after = self.observe()
            if self.signature(after) == self.signature(lines):
                break
            lines = after
        raise ValueError(f"Button {find_button!r} absent or ambiguous on {self.page}.")

    def scan(self, lines, find_button=None, prefix=False):
        if "form_swipe" in self.profile:
            if find_button:
                self.tap_visible_row(lines, find_button, prefix)
            return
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
                opening = " ".join(text.split()[:len(part)])
                if (not part or " ".join(part) in text or
                        (self.profile.get("pixel_font") and similar(" ".join(part), opening, .68))):
                    return lines
            return None

        return self.wait(match, f"the title and body of {self.page}")

    def wait_for_grant(self):
        # The command grant shares the first words. Require the distinctive explanation.
        welcome = self.strings["book.welcome"].split("§r ")[-1].split(".")[0]
        joined = False

        def received(lines):
            nonlocal joined
            if self.args.scene_ip and not joined and "trust" in self.profile:
                action = self.profile["trust"]
                button = self.label(lines, action["label"], action["box"])
                if button:
                    addresses = re.findall(r"\b(?:\d+\.){3}\d+:\d+\b", " ".join(l["text"] for l in lines))
                    if addresses != [f"{self.args.scene_ip}:19155"]:
                        raise ValueError("Trust prompt did not show the exact scene address.")
                    self.tap(center(button))
                    joined = True
                    return False
            text = " ".join(normalize(l["text"]) for l in lines)
            if normalize(welcome) in text:
                return True
            if self.profile.get("welcome_box"):
                chat = " ".join(l["text"] for l in lines if within(l, self.profile["welcome_box"]))
                # in a new world the line about the version comes right after it
                both = f'{self.strings["book.welcome"]} {self.strings["version.works"]}'
                return any(similar(text, chat, .72) for text in (self.strings["book.welcome"], both))
            return False

        self.wait(received, "the explanatory first-operator welcome in chat")

    def run(self):
        self.launch()
        self.actions(self.profile["join"])
        receipt = self.profile.get("receipt", "welcome")
        short = self.strings["book.got"].split("§r ")[-1]
        if receipt == "welcome":
            self.wait_for_grant()
        else:
            self.wait(lambda ls: any(normalize(l["text"]).endswith(normalize(short))
                                     and l["text"].rstrip().endswith(".") for l in ls),
                      "the shorter repeat book grant in chat")
        self.manifest["receipt"] = receipt
        self.save(receipt)
        if not self.profile.get("auto_selected"):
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
                                  ("settings", "settings.title", "settings.about"),
                                  ("main", "book.title", "book.three")]:
            self.page = page
            lines = self.page_state(title, body, previous)
            previous = (self.strings[title], self.box("title"))
            if page != "main":
                self.scan(lines, self.strings[BACK])
        self.adb("shell", "input", "keyevent", "KEYCODE_BACK")
        self.wait(lambda ls: self.label(ls, read, self.profile.get("read_box")), repr(read))
        if self.args.stage_chests:
            self.place_chests()
        if "inspect_target" in self.profile:
            self.tap(self.profile["inspect_target"])
            self.page = "inspect"
            lines = self.page_state("inspect.title", "inspect.prank" if self.args.stage_chests else None)
            self.save("inspect")
            self.scan(lines)
            if self.args.stage_chests:
                subprocess.run([Path(__file__).with_name("scene.sh"), "console", "scriptevent prankchest:status"],
                               check=True, timeout=20)
            self.adb("shell", "input", "keyevent", "KEYCODE_BACK")
            self.wait(lambda ls: self.label(ls, read, self.profile.get("read_box")), repr(read))
        self.actions(self.profile.get("leave", []))
        self.manifest["coverage"] = sorted(self.seen | ({"inspect"} if "inspect_target" in self.profile else set()))
        self.manifest["walkComplete"] = True
        self.manifest["complete"] = receipt == "welcome" and "inspect_target" in self.profile

    def place_chests(self):
        # Only scene.sh can direct these commands to the owned disposable world.
        scene = Path(__file__).with_name("scene.sh")

        def console(command):
            subprocess.run([scene, "console", command], check=True, timeout=20)

        for command in ("time set day", "gamerule dodaylightcycle false", "weather clear",
                        "give @p prankchest:prank_chest 1", "give @p minecraft:chest 1"):
            console(command)
        for name, x, slot in [("prank", 1.5, 850), ("vanilla", 4.5, 950)]:
            console(f"tp @p {x} -60 1.5 0 30")
            time.sleep(1)
            self.tap((slot, 1015))
            self.observe()
            self.save(name + ".item")
            self.tap((1200, 530))
            self.tap((1050, 1015))
            self.observe()
            self.save(name + ".placed")
        console("tp @p 1.5 -60 1.5 0 30")
        time.sleep(1)
        self.tap(self.profile["book_slot"])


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
    for field in ("read_box", "welcome_box"):
        if field in profile:
            box(profile[field])
    if "form_swipe" in profile:
        if [width, height] != [2400, 1080]:
            raise ValueError("The calibrated form rows require the 2400×1080 API35 layout.")
        swipe = profile["form_swipe"]
        point(swipe[:2])
        point(swipe[2:4])
        if len(swipe) != 5 or swipe[4] <= 0:
            raise ValueError("Expected a timed swipe between two coordinates.")
    if "trust" in profile:
        box(profile["trust"]["box"])
        if not normalize(profile["trust"]["label"]):
            raise ValueError("Supply a localized trust control.")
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
        for guard in action.get("require", []):
            box(guard["box"])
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
    p.add_argument("--scene-ip", type=ipaddress.IPv4Address, help="exact advertised LAN IP for Trust and Join")
    p.add_argument("--stage-chests", action="store_true",
                   help="place both chest types in the dedicated API35 scene after the menu tour")
    args = p.parse_args()
    if not re.fullmatch(r"emulator-\d+", args.serial) or args.timeout < 1:
        p.error("Use the dedicated emulator serial and a positive timeout.")
    try:
        profile = json.loads(args.profile.read_text())
        validate_profile(profile)
        if args.stage_chests and (profile["size"] != [2400, 1080] or "inspect_target" not in profile):
            p.error("Chest staging requires the 2400×1080 touch profile with an inspection target.")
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

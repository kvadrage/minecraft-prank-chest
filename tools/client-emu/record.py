#!/usr/bin/env python3
"""Film the retail game WITH its sound, by Android's own screen recorder (API 35 Play image, English, 2400x1080).

`adb shell screenrecord` writes no sound and `adb emu screenrecord` a useless track. The recorder behind the tile
"Screen record" takes a single app: its picture alone (no status bar, about 20 pictures a second) and its sound
(AAC mono, 43 packets a second, in step with the picture).

    record.py --adb <adb> --vision <vision> start          the game must be in front; it is paused afterwards
    record.py --adb <adb> --vision <vision> stop film.mp4  fetches the film and takes it off the device

From Python: r = Recorder(adb, vision, folder); r.start(); ...; r.stop("film.mp4").
Opening the quick settings brings up the game's pause menu: tap "Resume Game" first, it is in the film too.
For the takes turn Music to 0 % in the game's audio settings and Global up, and back afterwards.
"""
import argparse
import json
import subprocess
import sys
import tempfile
import time
from difflib import SequenceMatcher
from pathlib import Path


class Recorder:
    def __init__(self, adb, vision, folder, serial="emulator-5570"):
        self.adb = [adb, "-s", serial]
        self.vision = vision
        self.folder = Path(folder)
        self.note = self.folder / "before-recording.json"

    def shell(self, *args):
        return subprocess.run([*self.adb, "shell", *args], capture_output=True, text=True, stdin=subprocess.DEVNULL, timeout=30).stdout

    def look(self, name):
        """A screenshot: (its lines of text, a function that says how bright and how blue a pixel is)."""
        path = self.folder / f"{name}.png"
        path.write_bytes(subprocess.run([*self.adb, "exec-out", "screencap", "-p"], check=True, capture_output=True, timeout=30).stdout)
        lines = json.loads(subprocess.run([self.vision, "ocr", str(path)], check=True, capture_output=True, text=True, timeout=60).stdout)["lines"]
        return [(line["text"], line["rect"][0] + line["rect"][2] // 2, line["rect"][1] + line["rect"][3] // 2) for line in lines], path

    @staticmethod
    def find(text, lines, least=0.8, box=(0, 0, 2400, 1080)):
        near = [(SequenceMatcher(None, text.lower(), t.lower()).ratio(), x, y) for t, x, y in lines if box[0] <= x <= box[2] and box[1] <= y <= box[3]]
        return max((n for n in near if n[0] >= least), default=None)

    def tap(self, x, y, wait):
        self.shell("input", "tap", str(int(x)), str(int(y)))
        time.sleep(wait)

    def need(self, text, lines, path, **where):
        found = self.find(text, lines, **where)
        if not found:
            raise SystemExit(f"no «{text}» on the screen, see {path}")
        return found

    def tile(self):
        """Taps the tile. The OCR doesn't see its words beside the round picture, but those of its neighbour «Quick Share»."""
        self.shell("cmd", "statusbar", "collapse")
        time.sleep(0.8)
        self.shell("cmd", "statusbar", "expand-settings")  # opens on its first page
        time.sleep(1.4)
        for x1, x2 in ((2000, 400), (2000, 400), (400, 2000), (400, 2000)):
            lines, path = self.look("quick-settings")
            if self.find("Quick Share", lines, box=(740, 560, 1240, 720)):
                return self.tap(435, 640, 2.0)
            self.shell("input", "swipe", str(x1), "640", str(x2), "640", "500")
            time.sleep(1.5)
        raise SystemExit(f"no tile «Screen record», see {path}")

    def films(self):
        return sorted(f for f in self.shell("ls", "/sdcard/Movies").split() if f.startswith("screen-"))

    def switched_on(self, path, y):
        """The switch of the sound is blue left of its knob when it is on; off again for every film."""
        pixel = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-vf", f"crop=1:1:1545:{y}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], check=True, capture_output=True).stdout
        return pixel[2] - pixel[0] > 40

    def start(self):
        self.note.write_text(json.dumps(self.films()))
        self.tile()
        lines, path = self.look("recorder-1")
        self.need("Start Recording?", lines, path)  # if a film is running, the tile has just ended it
        self.need("A single app", lines, path)
        y = self.need("Record audio", lines, path)[2] + 22
        if not self.switched_on(path, y):
            self.tap(1585, y, 0.7)
        self.shell("input", "swipe", "1260", "850", "1260", "300", "400")
        time.sleep(0.9)
        lines, path = self.look("recorder-2")
        if not self.switched_on(path, self.need("Record audio", lines, path)[2] + 22):
            raise SystemExit(f"it would record without the sound, see {path}")
        _, x, y = self.need("Start recording", lines, path, box=(1200, 600, 1800, 1000))
        self.tap(x, y, 2.0)
        lines, path = self.look("recorder-3")
        self.need("Share or record an app", lines, path)
        self.tap(1106, 640, 5.0)  # the game is the first of the recent ones; then three, two, one

    def stop(self, target):
        self.tile()
        self.shell("cmd", "statusbar", "collapse")
        before = set(json.loads(self.note.read_text()))
        for _ in range(20):  # the film appears a few seconds after its end
            new = [f for f in self.films() if f not in before]
            if new:
                break
            time.sleep(1)
        else:
            raise SystemExit("no new film in /sdcard/Movies")
        subprocess.run([*self.adb, "pull", f"/sdcard/Movies/{new[-1]}", str(target)], check=True, capture_output=True, timeout=300)
        self.shell("rm", f"/sdcard/Movies/{new[-1]}")
        return Path(target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--adb", required=True)
    parser.add_argument("--vision", required=True, help="the compiled vision.swift")
    parser.add_argument("--serial", default="emulator-5570")
    parser.add_argument("--work", type=Path, default=Path(tempfile.gettempdir()) / "client-emu-record", help="for the screenshots of the way")
    parser.add_argument("what", choices=["start", "stop"])
    parser.add_argument("target", nargs="?", type=Path)
    args = parser.parse_args()
    if args.what == "stop" and not args.target:
        parser.error("stop needs the name of the film")
    args.work.mkdir(parents=True, exist_ok=True)
    recorder = Recorder(args.adb, args.vision, args.work, args.serial)
    if args.what == "start":
        recorder.start()
    else:
        print(recorder.stop(args.target))
    sys.exit(0)

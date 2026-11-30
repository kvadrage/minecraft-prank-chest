#!/usr/bin/env python3
"""Verify two complete retail captures against separately reviewed page specifications."""
import argparse
import json
import subprocess
from pathlib import Path

from capture import walk


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def verify_locale(locale, args):
    captures = args.captures / locale
    references = args.references / locale
    result = {"locale": locale, "pages": {}, "incomplete": []}
    issues = result["incomplete"]
    try:
        manifest = read(captures / "manifest.json")
        baseline = read(references / "profile.json")
        for key in ("versionName", "versionCode", "size", "profile", "locale"):
            if not manifest.get(key) or manifest[key] != baseline.get(key):
                issues.append(f"Profile mismatch or missing value: {key}")
        if manifest.get("locale") != locale or not manifest.get("complete"):
            issues.append("The capture did not complete for the requested locale")
        if issues:
            return result

        frames = {}
        for record in manifest["frames"]:
            frames.setdefault(record["page"], []).append(record["file"])
        pages = {page for _, page, _, _ in walk()} | {"welcome", "read", "inspect"}
        pages.update(spec.stem for spec in references.glob("*.json") if spec.name != "profile.json")
        for page in sorted(pages | frames.keys()):
            files = frames.get(page, [])
            if not files:
                issues.append(f"Missing capture: {page}")
                continue
            spec_path = references / f"{page}.json"
            if not spec_path.is_file():
                issues.append(f"Missing page specification: {page}")
                continue
            spec = read(spec_path)
            if (spec.get("page"), spec.get("locale")) != (page, locale):
                issues.append(f"Wrong page or locale in {spec_path.name}")
                continue
            if [f["image"] for f in spec["frames"]] != files or len(set(files)) != len(files):
                issues.append(f"Recorded and reviewed viewports differ: {page}")
                continue
            proc = subprocess.run(
                [args.vision, "check", spec_path, captures, references / "images"],
                capture_output=True, text=True, timeout=300,
            )
            report = json.loads(proc.stdout)
            if (proc.returncode, report["status"]) not in {(0, "pass"), (1, "fail"), (2, "incomplete")}:
                issues.append(f"Unexpected verifier result: {page}")
            result["pages"][page] = report
    except (OSError, ValueError, KeyError, TypeError, subprocess.TimeoutExpired) as exc:
        issues.append(str(exc))
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--vision", required=True, type=Path)
    parser.add_argument("--captures", required=True, type=Path)
    parser.add_argument("--references", required=True, type=Path)
    args = parser.parse_args()
    locales = [verify_locale(locale, args) for locale in ("ru_RU", "en_US")]
    statuses = [page["status"] for locale in locales for page in locale["pages"].values()]
    status = "pass"
    if "fail" in statuses:
        status = "fail"
    elif any(locale["incomplete"] for locale in locales) or "incomplete" in statuses:
        status = "incomplete"
    print(json.dumps({"status": status, "locales": locales}, ensure_ascii=False, indent=2))
    return {"pass": 0, "fail": 1, "incomplete": 2}[status]


if __name__ == "__main__":
    raise SystemExit(main())

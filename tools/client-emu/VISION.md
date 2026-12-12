# Checking a rendered page on macOS

Build the checker once. It uses Apple Vision for English and Russian OCR, and Core Graphics for visual comparisons. On this Mac the first recognition request spent time compiling its model. Allow extra time for the first frame.

```sh
swiftc -O tools/client-emu/vision.swift -o /tmp/prankchest-vision
/tmp/prankchest-vision ocr captures/main.png ru_RU > main-ocr.json
/tmp/prankchest-vision check main-ru.json captures goldens > main-report.json
```

`ocr` emits image dimensions and a list of observations with `text`, `confidence` and `rect`. The optional locale prioritizes the expected language during bilingual recognition and defaults to `en_US`. All rectangles use integer pixels in `[left, top, width, height]` order. Output includes text from the whole screen, which can include player names and chat. Store the PNGs and full reports under the task's ignored `artifacts/local/` directory when they contain personal information.

## Page specification

To check the verifier offline on macOS, run `tools/client-emu/selftest.sh` from the repository root. It builds Vision in a temporary directory, renders small bilingual SVG fixtures to PNG with macOS `sips`, and exercises both `vision check` and `verify.py`. It tests a passing two-locale manifest, planted text and icon errors, an incomplete scroll sequence, a build mismatch, and missing or unreviewed inputs. The Russian fixture exercises the Cyrillic/Latin P ambiguity in «P-книга». Both matching implementations strip Bedrock colour codes and normalize this spelling before comparing words.

Use one JSON specification per page, language, device profile and GUI scale. Include a frame for each scroll position needed to see the entire page. Frame image paths are relative to the captures directory. Golden paths are relative to a separate directory containing explicitly reviewed PNGs. A PNG must have the same dimensions as its golden.

For the `prank.placed` and `vanilla.placed` pages, set `"imageOnly": true` on the frame, omit `textArea` and `expectedText`, and use `form` for a tight reviewed crop of the placed block. The comparison uses `maxFormDifference` for that crop. All frames still receive the full-screen raw-key scan. Item tooltips, HUD checks and book pages require their own text area and expected visible words.

This copyable example describes an **invented 800 × 420 fixture** with two lines and a red square. Its text, geometry and thresholds serve only to illustrate the format. For the game, use readable localized strings from the add-on and reviewed game images.

```json
{
  "page": "example",
  "locale": "ru_RU",
  "reviewed": false,
  "frames": [
    {
      "name": "top",
      "image": "main.png",
      "golden": "main.png",
      "form": [40, 40, 740, 340],
      "textArea": [90, 75, 580, 240],
      "expectedText": ["Read the guide", "Читать книгу"],
      "icons": [{"name": "square", "rect": [60, 195, 25, 25]}],
      "maxFormDifference": 0.02,
      "maxIconDifference": 0.03
    }
  ]
}
```

1. Fix the client build, locale, dimensions, GUI scale, touch layout and scroll positions. Keep a separate profile when one changes. Use `ru_RU`, `en_US` or `en_GB`.
2. Review the complete visible text, including the ends of wrapped lines, against the intended localized content. Include each title, body passage and control label visible within `textArea` in OCR reading order. A missing repeated phrase needs its own entry. Capture every remaining passage at another scroll position, with unique filenames such as `main.01.png`. Specify the full form or a stable panel in `form`, and the acceptable bounds for text inside it in `textArea`.
3. Specify a tight crop per expected icon inside the form. Use an empty list when the frame intentionally contains none. Freeze stable UI and use repeated known-good captures to measure drift from animation, compression or the scene showing through the form. The checker downsamples each crop by roughly two in both dimensions, then averages absolute RGB differences with luminance weights. Results are on a 0–1 scale. Choose the smallest limits that pass good captures and reject a deliberately removed or replaced icon and a changed form. Insets of moving world pixels into these crops make the measurements unstable.
4. Have the owner review the golden, page/scroll coverage, expected text, geometry and tolerances, then set `reviewed` to `true`. Keep the approved baseline separate from each subsequent run. On a different client build, review newly captured frames before accepting them as new goldens.

## Reading results

| Exit | Status | Meaning |
| --- | --- | --- |
| 0 | `pass` | Every specified frame had a reviewed baseline, all checks passed. |
| 1 | `fail` | A frame showed a raw key, a missing or misplaced expected phrase, text crossing the specified bounds, or a visual difference over its limit. |
| 2 | `incomplete` | The tool needs review, a missing or valid input, a supported OCR language, matching image dimensions or a valid specification. |

A detected failure takes precedence when some checks are also incomplete. Read the `failures`, `incomplete`, per-region scores and OCR boxes in the JSON. A pass covers only the specified viewports and content. Compare the capture manifest with the planned page inventory for each locale before accepting a full run.

The checker and the audit scan full-screen OCR for `prankchest.` and the observed OCR variant `prankchestitem.`, ignoring case and allowing whitespace after the namespace. The OCR engine may confuse letters, skip a clipped line or misread a small period. It records confidence for inspection. Expected text is matched sequentially within `textArea` after normalizing case, punctuation and whitespace. The checker flags recognized lines whose centers fall inside this area and whose boxes extend outside it by more than one pixel. Missing text and form/icon differences provide additional signals where OCR misses a line altogether. New fonts, dynamic labels, scrolling and partial glyphs still need a human look when calibrating a baseline or investigating a failure.

## First retail capture audit

Use `audit.py` to triage frames before selecting goldens. It reads both locale manifests, including interrupted captures, and requires Pillow and the compiled Vision executable. Write its JSON to the private artifacts directory. The local install command was `python3 -m pip install --target "$private/pylibs" --only-binary=:all: --index-url https://pypi.org/simple Pillow==13.0.0`. Run `tools/client-emu/selftest.sh` for the independent generated fixtures.

```sh
PYTHONPATH="$private/pylibs" python3 tools/client-emu/audit.py \
  --vision "$private/vision" --captures "$private/captures" > "$private/first-audit.json"
```

Each frame records the number of OCR lines and any literal raw-key match. The report compares a recognized title or Read label to the intended localization and counts recognized Cyrillic and Latin letters in the form region. A low similarity or an absent welcome phrase warrants inspection. Minecraft's pixel font can produce confident OCR mistakes. Keep the report private because an incorrectly recognized form can include unrelated on-screen text.

On the calibrated 2400×1080 action form, the audit detects fully visible gray and green button rows and samples the pixels to their left. A nearly uniform icon region is flagged when fewer than 2.5% of samples differ from that row's background by more than 45/255 in any RGB channel. A nonempty region can still contain the wrong icon. Inspect lines near the horizontal bounds and scroll edges in adjoining viewports. The pixel checks skip modals and layouts whose geometry differs. Use the reviewed specifications and goldens for image regression checks.

When both chest placements are present, the report includes mean absolute differences per channel for the same 250 × 275 block region and two 80 × 80 hotbar slots. The translucent HUD includes the world behind it. Use the inventory for an opaque comparison.

Exit 1 indicates a raw-key match or possible blank icon. Exit 2 indicates an input error or incomplete capture. Exit 0 means the preliminary checks ran across the required pages without either flag. Goldens and clipping still need separate review.

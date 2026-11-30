# Retail Android walkthrough

`capture.py` launches the Play release (`com.mojang.minecraftpe`), joins a previously saved external server by tapping visible labels, waits for the grant message, selects the book in the hotbar and taps **Read** / **Читать**. It visits the 20 forms reachable from the operator's main book menu, cancels Reset and Custom, and can open the separate chest inspection form by tapping a staged chest. The coordinates and the OCR accuracy must be calibrated on a signed-in retail client. This runner has been checked against a synthetic navigation fixture. Actual game frames and baselines require a device run.

## Prepare the client and the scene

1. Use the dedicated emulator. Complete sign-ins privately, start the retail game once, save a server entry with a unique name, and leave it at the title screen. Record the game's visible version. Match it to the test BDS build, verify that it loads both packs and that the player is an operator. Use touch controls, enable the HUD, and keep landscape resolution, safe area, GUI scale and input mode fixed.
2. On a dedicated test-build world, the console hook `scriptevent prankchest_test:bot {"id":81,"op":"bookGiven","clear":true}` resets the once-per-world grant immediately before the operator joins. Match the `PRANK_BOT` response by ID. For repeats, prepare an empty hotbar and a consistent view in the disposable scene. The `player` hook returns book slot, rights and selected slot. Alternatively use a fresh playtest world per language. A repeat run may select the shorter operator-command receipt explicitly. It is recorded as a separate case and does not establish the first-join welcome. An ordinary item injection doesn't produce that message. Use the real Read control to open the book.
3. Compile the OCR tool with `swiftc -O tools/client-emu/vision.swift -o /tmp/prankchest-vision`. Read `versionName` with `adb -s "$SERIAL" shell dumpsys package com.mojang.minecraftpe | rg 'versionName='`. Make a private reference PNG per UI state with `adb -s "$SERIAL" exec-out screencap -p > screen.png`. Running `/tmp/prankchest-vision ocr screen.png` returns lines and their screen-space rectangles. Keep unredacted captures in `artifacts/local/`.
4. Build a private JSON profile for each locale from the observed frames. All coordinates are integer **pixels**, origin top left. Set `id` to a descriptive calibration name identifying the device, GUI scale, touch mode and renderer. The profile pins `version_name` to the exact Android package value and `size` to `[width,height]`. A size/version mismatch stops before navigation.

| Profile field | Value to measure |
| --- | --- |
| `join` | Nonempty ordered list of visible navigation actions. Start at the title screen. Include the unique saved server name and the final join control if shown. Include the resource-pack prompt if this profile expects one. Warm and cold pack caches can produce different screens. |
| `book_slot` | `[x,y]` inside the granted P-Book hotbar slot. |
| `title` | `[x,y,width,height]` covering the author's form title. Exclude body and button labels whenever possible. |
| `scroll` | The scrollable form viewport below the title. Include button labels and body text. Keep the central vertical swipe path on the scroll surface. |
| `overrides` | Optional object keyed by page, e.g. `reset` or `delay.custom`, with a `title` and/or `scroll` rectangle overriding the defaults. Use this for different modal positions. |
| `receipt` | Defaults to `welcome`. The full introductory explanation distinguishes the first grant. Set `given` for the shorter command receipt. |
| `read_box` | Optional rectangle around the visible touch action, particularly when chat also contains a matching label. |
| `inspect_target` | Optional `[x,y]` on an in-reach chest in a previously staged touch scene. Keep the camera and controls fixed. With this field the inspection page is required for run completion. |
| `custom_invalid` | Optional object with a tap point `field`, input-text rectangle `box`, and `submit` list of guarded visible actions. The runner types the invalid suffix `qaerror`, verifies it in the field and then submits it. The localized format-error screen is saved as `delay.custom.invalid.png`. |
| `leave` | Optional ordered actions starting on the world HUD. Can return to the title screen for the next language run. |

A navigation action such as `{"label":"Servers"}` waits for one matching OCR line and taps its center. Use the **observed** localized labels. For ambiguous labels, include a `box` in pixels. Use `{"label":"<observed label>","back":true}` for Android Back, or `{"label":"<observed label>","swipe":[x1,y1,x2,y2]}` for a calibrated swipe. The latter coordinates stand for four integers in the JSON profile. If changing language through the menus, prepend the observed options to the target locale's `join` sequence. Include the return to the title screen. No script inputs account data. A missing label or a foreign foreground app ends the run with an error.

## Run both locales

With `$PRIVATE` set to this task's `artifacts/local`, and `$SERIAL` to the dedicated emulator serial, run each capture against its prepared scene. Use a fresh output directory for each attempt.

```sh
python3 tools/client-emu/capture.py --serial "$SERIAL" --vision /tmp/prankchest-vision \
  --profile "$PRIVATE/en-profile.json" --locale en_US --out "$PRIVATE/captures/en_US"
# Reset the grant and hotbar on the disposable scene before the next join.
python3 tools/client-emu/capture.py --serial "$SERIAL" --vision /tmp/prankchest-vision \
  --profile "$PRIVATE/ru-profile.json" --locale ru_RU --out "$PRIVATE/captures/ru_RU"
```

For a private SDK outside PATH, pass `--adb /path/to/platform-tools/adb`. The runner resolves expected button labels from the RP lang files. Each form must have the expected title inside its calibrated region. Pages with a static body also require its opening words. It saves the first viewport as `PAGE.png` and subsequent scroll positions as `PAGE.01.png`, etc. A slow partial swipe and settled OCR positions determine the end of the scroll region. `manifest.json` records actual filenames, page IDs, version and completion. `welcome.png` captures the explanatory first-grant message. A command grant instead produces `given.png`. `read.png` captures the touch control. `walkComplete` records the menu traversal and all enabled optional actions. `complete` also requires a first-grant welcome and the separate chest inspection. `coverage` lists the visited form IDs, including the invalid-input case when enabled. A failed run retains the last captured frame in `last.png` for diagnosis.

A completed walk establishes navigation and capture. Verify actual line endings, required text, button art and perceptual differences against independently reviewed real-game baselines for this locale, resolution, renderer, version and profile. Scrolling and OCR matches alone cannot certify that every glyph or icon was drawn.

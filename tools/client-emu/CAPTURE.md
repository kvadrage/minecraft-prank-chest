# Retail Android walkthrough

`capture.py` drives the retail Play release (`com.mojang.minecraftpe`). It joins a saved external server, waits for the first grant, taps **Read** / **Читать**, visits the operator's 24 menu pages and cancels Reset and Custom. On the dedicated flat world it can also place and compare two chests and open the separate inspection form.

## Repeat on PrankChest_API35

The supplied profiles use 1.26.71.1 (2026-12-21; before that 1.26.70.3, with the same layout), 2400 × 1080 landscape, the default joystick and tap controls, the original UI scale and software rendering. Start the signed-in game, select the desired language in Settings, and start a [fresh world](SCENE.md). Use the same game language as the selected profile. Keep the device on **Play → Servers → My servers → PrankRender** with the server details and the green Play button visible. My servers is at the bottom of the server list. Check the saved address against the scene's printed address before starting. The game hides it behind Show.

```sh
private="$PWD/docs/agents/tasks/2026-11-30-client-emulation/artifacts/local"
export PATH="$private/sdk/platform-tools:$PATH"
export CLIENT_BDS_VERSION=1.26.71.1
swiftc -O tools/client-emu/vision.swift -o "$private/vision"
tools/client-emu/scene.sh start
# The IPv4 address printed above: en0 is the cable on this Mac, en1 the Wi-Fi.
scene_ip=$(ipconfig getifaddr en0 || ipconfig getifaddr en1)
locale_id=en_US
python3 -B tools/client-emu/capture.py --serial emulator-5570 --vision "$private/vision" \
  --locale "$locale_id" --profile "tools/client-emu/api35-$locale_id.json" \
  --scene-ip "$scene_ip" --stage-chests --timeout 60 --out "$private/captures/$locale_id"
# Save & Quit in Minecraft, then stop the owned scene.
tools/client-emu/scene.sh stop
```

Repeat with `locale_id=ru_RU` after changing the game language and starting a new scene. Each output directory must be new. Use a new parent directory for subsequent pairs. A server restart can trigger another trust dialog. With `--scene-ip`, the runner accepts it only when the visible endpoint exactly matches that IPv4 address and port 19155. A timeout before spawn can be retried on the same scene from My servers. After a grant, use a fresh world to repeat the welcome.

In this layout the first hotbar slot is already selected. The welcome poll reads the explanatory chat rectangle, then a separate frame records the Read button. The profiles use stationary 145 ms touches and vertical swipes along the icon strip. The runner saves overlapping viewports on its way to the last row of each menu. Vision can render Read as “fiead” and Ores as four unrelated characters. Navigation allows close text matches in calibrated rectangles. In the section list, two recognized siblings can also establish a missing target's row using the measured 160 px spacing. These are navigation cues. Use [the audit and verifier](VISION.md) for independent evidence.

`--stage-chests` is for one test player on this script's fresh world. It gives the two chest items via the owned scene console and uses touchscreen placement at identical camera angles three blocks apart. It records item names and both placed blocks with an empty hand, returns to the first position, selects the book and checks that the inspection identifies a P-Chest. Review the console's placement and chest-check counters alongside the images.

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

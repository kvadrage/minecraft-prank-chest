# Real rendering client for Prank Chest

## Recommendation

**Use the Android AVD with the licensed Google Play release for pre-release visual checks on this Mac.** Retail 1.26.70.3 joined a matching online-mode BDS over NetherNet, rendered both production packs and accepted touch input through adb. Vision can navigate the pixel font with geometry and localized labels. It misreads individual letters and symbols often enough that a text-only pass would be misleading. Keep the screenshot review and version-specific goldens alongside the existing headless tests. The Windows PC remains the desktop option and the iPad can check iOS-specific layout.

## Options compared

Costs below are planning estimates for initial setup, excluding test development. Prices are from US storefronts as checked on 2026-11-30. The owner handles account access, purchases and device approvals.

| Route | Compatibility evidence and limits | Setup and licensing | Input, capture and reliability |
|---|---|---|---|
| **A · ARM64 Android Emulator on this Mac** | Google's Play Store phone images are release-signed. Use ordinary adb shell privileges. Mojang lists Android 9+, more than 1 GB RAM, 1 GB storage and GLES 3.1+. Play filters eligibility per device. The owner installed the game and signed in. Gameplay, server UI and touch placement worked on 1.26.70.3. [Play filters](https://developer.android.com/google/play/filters) [AVD profiles](https://developer.android.com/studio/run/managing-avds) · [Mojang requirements](https://help.minecraft.net/hc/en-us/articles/4408896232461-Minecraft-Bedrock-Edition-for-Android-Requirements-and-Troubleshooting) | Allow 1–2 h, 3–5 GB downloading, 16–32 GB free. Google lists the Android 15/API 35 r9 ARM64 Play image alone at 1,789,211,399 bytes. Official Minecraft costs $6.99 if the owner lacks the Android entitlement. Trial multiplayer is disabled. [Google image catalogue](https://dl.google.com/android/repository/sys-img/google_apis_playstore/sys-img2-4.xml) · [Mojang on Play](https://play.google.com/store/apps/details?id=com.mojang.minecraftpe&gl=US) · [Trial FAQ](https://www.minecraft.net/en-us/free-trial) | Touch taps/swipes through adb, PNG, video and logcat. Pin the device profile, display scale and orientation. Ordinary screenrecord supplies silent video. Host and software GPU paths can produce different frames. [adb](https://developer.android.com/tools/adb) · [Acceleration](https://developer.android.com/studio/run/emulator-acceleration) |
| **B · Windows 11 ARM VM** | Parallels explicitly documents Bedrock via x64 emulation and lists Store processor checks, Xbox sign-in and mouse capture failures. DirectX support reaches 11.1. UTM 5.0.9 also offers Windows DirectX with an experimental driver and limited game compatibility. Neither vendor establishes either project build on this Mac. [Bedrock compatibility](https://www.parallels.com/apps/steam/) · [Graphics limits](https://kb.parallels.com/en/122485) · [UTM release](https://github.com/utmapp/UTM/releases/tag/v5.0.9-2) | Allow 2–4 h, ~6–10 GB downloads, a virtual disk of at least 64 GB and extra room for snapshots. Existing Windows game entitlement. Microsoft calls for a separate Windows Pro VM license ($199.99 retail if needed); its linked guidance names M1–M3 Macs. UTM is free. Parallels Pro offers a 14-day trial and host CLI, US list $119.99/year. [Windows license](https://support.microsoft.com/en-us/windows/experience/platform-variants/options-for-using-windows-11-with-mac-computers-with-apple-m1-m2-and-m3-chips) · [Windows price](https://www.microsoft.com/en-us/d/windows-11-pro/dg7gmgf0d8h4) · [Parallels](https://www.parallels.com/products/desktop/buy/) | Same guest runner as C. Validate rendering and Xbox login before spending time on page navigation. Plain mouse use cannot establish the touch label. |
| **C · Owner's physical Windows PC** | Project records play on Bedrock 1.26.13. PC reachability and unattended control are unknown. This route renders on the PC. [Project context](../../../../CLAUDE.md) | Existing game and Windows licenses. Allow 30–90 min and under 1 GB extra for a runner/captures with an installed client. Owner authorizes the session and opens the runner on the unlocked desktop. | Trigger a resident runner from the Mac. GUI automation launched as an SSH/WinRM service lacks the interactive desktop. RDP minimization or disconnect can break capture/input. Use native input, DXGI frame capture and optional WASAPI loopback. Verify whether injected touch actually produces the HUD. [pywinauto](https://pywinauto.readthedocs.io/en/latest/remote_execution.html) · [Touch](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-injecttouchinput) · [DXGI](https://learn.microsoft.com/en-us/windows/win32/direct3ddxgi/desktop-dup-api) · [Audio](https://learn.microsoft.com/en-us/windows/win32/coreaudio/loopback-recording) |
| **D · Linux/Android launchers and containers** | The mcpelauncher README includes experimental ARM64 **macOS** through 1.21.73. Newer release notes fix 26.60 launch and describe 26.50+ Mac GPU differences. The README ceiling is stale. Compatibility with 1.26.66 and this add-on remains unproved. It is an unofficial launcher using a translated game runtime, excluded by scope. [README](https://github.com/minecraft-linux/mcpelauncher-manifest/blob/ng/README.md) · [26.60 fix](https://github.com/minecraft-linux/mcpelauncher-manifest/releases/tag/v1.8.7-qt6) · [Mac builds](https://github.com/minecraft-linux/macos-builder/releases/tag/v1.8.5) | Waydroid needs a GNU/Linux environment and Android container. ReDroid needs Linux kernel support and graphics configuration. On macOS these imply a Linux guest plus Android images, several GB and hours of work. The projects are free, but any Android game entitlement is separate. No certified retail Play path for these guest configurations was established. [Waydroid VM graphics](https://docs.waydro.id/faq/get-waydroid-to-work-through-a-vm) · [Waydroid Play certification](https://docs.waydro.id/faq/google-play-certification) · [ReDroid](https://github.com/remote-android/redroid-doc) | adb/frame capture is plausible for the Android containers. Kernel, GPU, Play eligibility and version matching introduce more dependencies than A. Research only. |
| **E · Unofficial Mac ports or modified game clients** | Excluded by the brief. No version, renderer, network or automation results claimed. | No download, setup or spend. Use the platform store entitlement for the unmodified game. [Minecraft EULA](https://www.minecraft.net/en-us/eula) | No experiment. |
| **Fallback · Owner's real iPad** | Project records play on 1.26.66. It renders the actual iPad touch layout while the Mac drives it. The tester could target the installed app by bundle ID. App-specific interaction remains untested. [Apple installed-app launch](https://developer.apple.com/documentation/xcuiautomation/xcuiapplication/init%28bundleidentifier%3A%29) | Existing iPad entitlement. Allow 1–3 h and tens of GB if full Xcode is needed. Owner supplies and trusts the device, enables Developer Mode and signs the test runner. Xcode installation needs approval. [Device setup](https://appium.github.io/appium-xcuitest-driver/latest/device-preparation/) · [Provisioning](https://appium.github.io/appium-xcuitest-driver/latest/getting-started/provisioning-profile/) | XCUITest can deliver coordinate taps and capture frames. In-game accessibility labels may be absent, so use the same visual waits as Android. Keep separate iPad reference images. [Apple taps](https://developer.apple.com/documentation/xcuiautomation/xcuicoordinate) · [Screenshots](https://developer.apple.com/documentation/xcuiautomation/xcuiscreenshotproviding) |

## Local evidence

| Observed on this Mac | Result |
|---|---|
| Setup | macOS 27.2.1, M4 Pro, 24 GiB RAM, 335 GiB free at start. Command-line tools, a portable Temurin JRE, emulator, platform tools and Android 15/API 35 Google Play r9 were installed in the task’s ignored directory. The archives total ~2.43 GB. The installed SDK measured 3.6 GiB, AVD 1.8 GiB. The Play sign-in screen was ready about seven minutes after approval. Incremental spend by the agent was $0. [Versions, sizes and commands](artifacts/device-check.txt) |
| GPU | With the same Pixel 6 guest, `-gpu host` advertised GLES 3.0. With `-gpu software`, PackageManager advertised 0x30001 and SurfaceFlinger reported GLES 3.1 through ANGLE/SwiftShader. Android UI rendered at 1080 × 2400, 420 dpi. Minecraft rendered at 2400 × 1080 in landscape. No frame rate benchmark was taken. [Device probe](artifacts/device-check.txt) |
| Input and screenshots | After normal USB debugging consent, adb shell UID 2000 could tap a launcher icon and capture lossless PNGs. Opening the retail Play link displayed the Google sign-in screen. Apple Vision read its English labels. These two reduced PNGs show the real guest before any account input. [Launcher](artifacts/android-home.png) · [Play sign-in](artifacts/google-play-before-sign-in.png) |
| Network and scene | From Android, both 10.0.2.2:19132 and the server’s advertised LAN IPv4:19132 returned HTTP 404 to GET /. A separate, fresh BDS 1.26.66.1 loaded the production add-on, answered its console and shut down normally on TCP+UDP 19155. These probes cover TCP and server setup. The December 12 run subsequently verified a negotiated session on 19155 with 1.26.70.3 and localized pack text. [Device probe](artifacts/device-check.txt) · [Scene evidence](../../../../tools/client-emu/SCENE.md) |
| Automation | The walkthrough was exercised in both languages against a synthetic navigation fixture. The Vision checker ran on bilingual synthetic PNGs; the planted missing icon, missing words, bounds violation and raw key generated failures. Missing, unreviewed or self-referential goldens produced incomplete evidence. These fixtures establish checker behavior. The December run added real-client calibration and chest comparisons. See the retail results below. [Walkthrough](../../../../tools/client-emu/CAPTURE.md) · [Checker](../../../../tools/client-emu/VISION.md) |

## Retail run on 2026-12-12

**Both final operator walks completed from the saved server screen without intervention.** Each fresh world produced 32 full-resolution PNGs in about two minutes. The preliminary visual audit returned 1 because the server's give receipt exposed a translation key. Reviewed goldens are still pending. [Evidence index](artifacts/README.md) · [Results JSON](artifacts/retail/summary.json)

| Observed | English (US) | Russian |
|---|---|---|
| First grant and touch entry | [Read](artifacts/retail/en_US/read.png) → [P-Book](artifacts/retail/en_US/main.png) | [Читать](artifacts/retail/ru_RU/read.png) → [P-книга](artifacts/retail/ru_RU/main.png) |
| Operator coverage | [20 menu forms and inspection](artifacts/retail/en_US/manifest.json) | [20 menu forms and inspection](artifacts/retail/ru_RU/manifest.json) |
| Name and appearance | [P-Chest](artifacts/retail/en_US/prank.item.png) · [Chest](artifacts/retail/en_US/vanilla.item.png) | [P-сундук](artifacts/retail/ru_RU/prank.item.png) · [Сундук](artifacts/retail/ru_RU/vanilla.item.png) |
| OCR and pixels | 53 fully visible button rows sampled, 0 possible blank icons | 53 fully visible button rows sampled, 0 possible blank icons |
| Scene console after inspection | `books given 1, opened 1, chest checks 1` | `books given 1, opened 1, chest checks 1` |

### Findings for the add-on

- **Untranslated console feedback.** In Russian, `give @p prankchest:prank_chest 1` printed `prankchest.item.prank_chest` in chat. The same line remained across three frames. The vanilla grant also used English “Chest”. The selected item labels below were correctly localized. A tutorial covered part of the English receipt. The book itself showed localized text in both languages. Vision missed the first period, so the first audit overlooked the key. The checker now catches the observed `prankchestitem.` variant and the fixture tests it. [Russian give receipt](artifacts/retail/ru_RU/prank.item.png)
- **Low contrast.** The hour and day captions on the delay presets are difficult to read in both languages. The English calibration crop at (1180, 800), 330 × 50 px, contained #AAAAAA text against #C6C6C6, about 1.36 to 1 relative luminance contrast. Try the default button text color for these captions in a future build. Dark green and blue ore labels were also harder to read against scenery through the panel. [English delay](artifacts/retail/en_US/delay.01.png) · [Russian delay](artifacts/retail/ru_RU/delay.png) · [Ores](artifacts/retail/en_US/wbw.ores.png)
- **Wrapping and icons.** I reviewed both sets including the scroll positions for main, the section index and delay. All nine section buttons appeared with art. Partial rows at the panel edges were readable in adjacent views. I saw no missing line endings or raw keys in the forms. Vision flagged five frames near vertical edges and none near horizontal edges. It read Russian “Настройки” as “Нзстройки” in the welcome, which explains the failed exact tail match in the JSON. Scrolled frames retain the first view per swipe depth. New swipe distances, scale or game builds need a fresh check for gaps. [Russian section index](artifacts/retail/ru_RU/wbw.png) · [middle](artifacts/retail/ru_RU/wbw.01.png) · [end](artifacts/retail/ru_RU/wbw.02.png)
- **Placement and inventory.** The client placed both items, separated by three blocks. In both worlds BDS logged `prank item uses 1, placed 1 (0 by held item, 0 by last item)`. With matching camera angles, the 250 × 275 central block crops differed by RGB means of 0.0521, 0.0679 and 0.0326 on a 0–255 scale. The translucent hotbar slots differed by up to 1.47 on average per channel. In the opaque inventory the two 130 × 130 icon crops were pixel-identical. [P-Chest](artifacts/retail/ru_RU/prank.placed.png) · [vanilla](artifacts/retail/ru_RU/vanilla.placed.png) · [inspection](artifacts/retail/ru_RU/inspect.png) · [inventory](artifacts/retail/member-ru/chest.png)
- **Member spot check.** After the Russian operator walkthrough, I used `scene.sh console 'deop @p'` on the single-player test scene and drove the touch controls with adb. The counter and settings rows disappeared. The delay became “через некоторое время”, the break/drop detail was hidden and two tips remained. A book tap on the registered chest opened its inventory. I restored Operator with `op @p` before leaving. [Main](artifacts/retail/member-ru/main.png) · [How 2](artifacts/retail/member-ru/how2.png) · [How 3](artifacts/retail/member-ru/how3.png) · [Tips](artifacts/retail/member-ru/tips.png)

### Setup, calibration and limits

The owner completed Q2. The package reported `versionName=1.26.70.3` and `versionCode=972607003`. The signed-in title screen displayed `v26.70`. Startup used the cached official server from `tools/playtest/.data-1.26.70.3`. The dedicated container `prankchest-x-codex-render` published TCP and UDP 19155. Its log showed `[PrankChest] v0.5.0 loaded`. The server warned about the deprecated address prefix in `server-udp-ports`. The LAN address advertised in that format worked from the guest.

The English calibration run joined through **Add and play → Proceed → Trust and Join**. No resource-pack prompt appeared. The book arrived in the selected first slot. Ordinary short adb taps sometimes failed to register. A stationary 145 ms swipe gave reliable touches. Each fresh scene could ask for trust again. One delayed answer timed out with “Multiplayer Connection Failed”. Returning to the saved entry and promptly accepting the matching endpoint recovered the session. The profiles now check the port, saved name and localized join control, and check the visible endpoint before accepting the trust prompt.

Vision sometimes returned `fiead` for Read and `What becones what` for the section index. During calibration a run stopped on Ores. The section locator now takes two neighboring row labels and their 160 px spacing into account. A local resume helper reached the inspection frame but failed while finalizing its manifest. The calibration folder stays private.

R1–R3 from the interim review are covered by the common Russian title normalization, `tools/client-emu/selftest.sh` and the live welcome capture. The self-test exercises the real checker on 54 generated viewports and injects failures. A private adb burst during the first join caught the chat line. The calibrated runner can read it directly during the usual foreground and OCR poll. The same HUD frame shows the book, the touch button and the longer first-grant explanation.

After both runs I replayed the localized OCR checks on the saved forms and verified the explicit Android launcher component `com.mojang.minecraftpe/.MainActivity`. I restored English (US), turned off **Enable auto update** on the Minecraft listing per Q2, reopened the menu to verify it and returned to the signed-in title screen. I stopped the disposable server and confirmed only the shared play server remained. The optional audio level measurement, custom-input error case and comparison against owner-approved goldens remain unverified. `verify.py` returned 2 (missing reference profiles). A capture exit of 0 records the completed route. It does not certify every glyph or establish a visual regression baseline.

The only additional Python package was Pillow 13.0.0, installed from PyPI as a wheel into the task's ignored `artifacts/local/pylibs` for the preliminary pixel audit. Removing this directory removes that local dependency. Game frames with private information, raw session logs, worlds, the SDK and emulator data stay under `artifacts/local/`. [Setup and cleanup](../../../../tools/client-emu/README.md)

On this checkout, all 98 unit tests passed and TypeScript typechecking succeeded. Six offline checks of the two-locale verifier covered full synthetic manifests, absent input, a missing reviewed error page, a missing scroll capture, a failed image check and a mismatched build. The rendering experiment did not invoke the shared E2E runner.

The project already verifies delivered form data and sound events through BDS and protocol bots. Its captured form text is useful as the expected wording for OCR. Client pixels, actual touch interactions and audible output require independent evidence. [Existing pipeline, §§10–14](../../../ADDON-PIPELINE.md)

## Reproduce the rendering checks

Start with the [tested local commands](../../../../tools/client-emu/README.md). Use the [API35 walkthrough](../../../../tools/client-emu/CAPTURE.md) for exact parameters, then the [first-capture audit](../../../../tools/client-emu/VISION.md).

1. **Check the client and server.** Use the owner-signed-in retail game. Select the target emulator explicitly via `adb -s <serial>`. Record the title-screen version, `adb -s <serial> shell dumpsys package com.mojang.minecraftpe` versionName/versionCode, GUI scale and touch scheme. A Google Play or Microsoft Store update can change the multiplayer build. Choose BDS to match the game patch (e.g. client 1.26.66 → BDS 1.26.66.1). Per-app Play update settings or a VM snapshot can preserve a working combination temporarily. Match afresh on every run. [Google Play updates](https://support.google.com/googleplay/answer/113412) · [Microsoft Store updates](https://support.microsoft.com/en-us/accounts-billing/get-updates-for-apps-and-games-in-microsoft-store)
2. **Join and capture first grant.** Enter the server under Play → Servers → Add Server using the Mac's LAN IP and advertised port. Use 19155 for these isolated runs. The emulator alias 10.0.2.2 reaches host loopback. NetherNet advertises its UDP endpoint separately, so verify the guest can reach the advertised LAN address. Wait for both BDS join and a stable, nonblack world/HUD frame. First-grant evidence requires the first Operator on a fresh, isolated world with an available inventory slot. Capture both book/hotbar and the localized chat line. The shared playtest world may have already consumed that one-time grant. [Emulator addressing](https://developer.android.com/studio/run/emulator-networking-address) · [LAN setup](../../../../tools/playtest/start.sh)
3. **Prepare repeatable scenes.** The supplied `scene.sh start` uses production BP/RP and plain console commands on a fresh `prankchest-x-codex-render` server, TCP+UDP 19155. Each locale can exercise an actual first grant. In a separate test-build world, the existing hooks can also set scenes. For 1.26.5x+ publish both protocols and advertise that Mac LAN address and host UDP port. Keep Xbox authentication enabled. In the test build, the console hook `scriptevent prankchest_test:bot {"id":101,"op":"player","name":"<test-player>"}` returns inventory and permissions in `PRANK_BOT` with the same ID. Use `tp`, `give` and `chest` there as needed. Restrict `setup` to a disposable world because it resets settings and first-grant state. The normal LAN pack has no test hooks. [Hook implementation](../../../../tests/e2e/scripts/e2e_tests.js) · [Caller](../../../../tests/e2e/bot/lib.mjs)
4. **Navigate from the touch HUD.** Select the P-Book, aim clear of blocks, identify the on-screen **Read / Читать** rectangle and tap its center. Keep before/after PNGs. A hook that opens a form bypasses this check. From main, follow visible buttons through How 1–3, the What becomes what index and all nine sections, Never touched, Tips, Settings, Delay, Custom, the reset confirmation and the chest-inspection form. Include custom-input error states on the disposable scene. Run in `ru_RU` and `en_US` using the **game's** language setting. Wait for each expected localized page title and first/last content anchors, scrolling long pages and saving all viewports. Time out mismatches, retain the failing frame and report missing pages. [Page flow](../../../../src/behavior_pack/scripts/book.js) · [Section list](../../../../src/behavior_pack/scripts/guide_content.js)
5. **Score actual pixels.** For each viewport retain the PNG, page/locale, input, OCR words with boxes and comparison result. Compare normalized expected strings from the corresponding localized form, including final words across line wraps. Run Russian and English OCR over the full frame, search for raw `prankchest.` keys and compare expected text and its bounds within the form. Review low-confidence OCR in the report. Compare each expected button icon crop to its reviewed reference. Compare the aligned form with a perceptual tolerance calibrated on repeated captures of the same scene. Mask moving scenery, cursor and changing counters narrowly. Key references by client build, platform, dimensions, locale and scale. A missing reference or ambiguous OCR needs review. Keep full/private captures under `artifacts/local/`. Scrub names and keep committed examples under 1 MB.
6. **Compare chests and sound.** Capture each placed chest from the same camera pose, facing and lighting, with enough separation to avoid forming a double chest. Compare aligned crops and inventory icons and test the localized tooltip separately. For sound, record client audio with fixed mixer volume, compare sound-enabled and muted-control downgrades, and align the event with the server tick. Compare peak dBFS against a reviewed recording from that device. Log success and silent video alone cannot establish loudness. On the Mac, an optional route to test is capturing the emulator’s app audio using ScreenCaptureKit, then measuring the recording with the installed ffmpeg volumedetect filter. On Windows, Creator content logs can help explain missing textures. [Apple audio capture](https://developer.apple.com/documentation/screencapturekit/capturing-screen-content-in-macos) [Bedrock content logs](https://learn.microsoft.com/en-us/minecraft/creator/documents/contenterrorlog)

## Proposed shared changes

- **`docs/ADDON-PIPELINE.md`** — After §14, add a short rendering recipe with the verified device/build pair, owner setup, the test-world/hook distinction, coverage matrix, baseline review and private artifact locations.
- **`tests/e2e/run.sh`** — After one verified end-to-end run, add an opt-in `--client` entry invoking the device runner against an isolated, version-matched server. Require the existing lock when invoking this shared script. Give the client path a separate device, world, container and port configuration, and fail when no rendered frame was captured.

## Open questions

The owner decision and the next action are tracked in [QUESTIONS.md](QUESTIONS.md) and [STATUS.md](STATUS.md). Review the first real frames before adopting baselines or calling these checks release gates.

## Review by Claude (interim, 2026-11-30 — before the retail run)

Scope: commits b4e3319…21412fa on `codex/client-emulation`. The task is `blocked` on Q2 (owner sign-in, planned for
2026-12-01), so this is an interim review of what can be checked without the game. **Not integrated yet**: there are
zero game frames, so the runner and the checker are calibrated against nothing. Integration into
`feat/v0.5-book-settings` waits for the first real run.

### Re-checked by Claude on this Mac
| Claim | How | Result |
|---|---|---|
| AVD up, Play image, GLES 3.1 with `-gpu software` | `adb -s emulator-5570 emu avd name`; `pm list features`; `pm path com.android.vending`; `pm list packages com.mojang` | `PrankChest_API35`, Android 15, 1080×2400, `reqGlEsVersion=0x30001`, Phonesky present, Minecraft absent — as reported |
| Guest reaches the NetherNet listener | toybox `nc` from the guest to `10.0.2.2:19132` and to the Mac's LAN IPv4 `:19132` (`prankchest-play`) | both `HTTP/1.1 404 Not Found` — as reported (TCP signaling only; the UDP game session is still unproven) |
| Screen capture + OCR | `adb exec-out screencap -p` of the live screen; `swiftc -O vision.swift`; `vision ocr` | builds; reads every English label of the Play sign-in screen, ~0.5 s per frame |
| Runner code | `python3 -m py_compile capture.py verify.py`; read `walk()` against `src/behavior_pack/scripts/book.js` | compiles; the operator flow matches book.js (main → How 1–3 → back, What becomes what + the 9 `WBW_SECTIONS` ids → back, Never touched, Tips, Settings → Reset → Cancel, Settings → Delay → Custom…, then Back up to the HUD). All lang keys it uses exist in `en_US` and `ru_RU`. It presses no preset/sound/reset button, so the scene's settings stay unchanged |
| Unit tests | `npm test` | 98/98 |
| Hygiene | diff, `git check-ignore`, committed PNGs | only the task folder and `tools/client-emu/` changed; no shared file touched; commits signed off; `artifacts/local/` (6.1 GB: SDK, JRE, AVD, scenes) is ignored; the two committed PNGs are pre-sign-in and show no personal data |

### Independent check of the deciding conclusions
A separate reviewer agent tried to refute the deciding claims from public sources (2026-11-30):
- **GLES 3.1 is required — holds.** Mojang's Android requirements list Android 9+, > 1 GB RAM and OpenGL ES 3.1+
  (GLES 3.0 devices dropped in March 2025). A Bedrock build on a GLES 3.0 Android (WSA, 2026-10) shows the splash
  and then a black screen with GL errors. The emulator's own boot log here warns: *API level '35' requires GLES 3.1,
  please consider using 'software' rendering mode or GuestAngle … Hardware rendering for OpenGL is deprecated on macOS.*
- **`-gpu software` is not the only route to 3.1 — refuted.** The emulator also offers `-feature GuestAngle`
  (ANGLE in the guest → Vulkan → MoltenVK / KosmicKrisp → Metal, i.e. the real GPU; this AVD reports
  `supportsGuestAngle=1`). Third-party reports: GLES 3.1 and ~2.5× faster than software, still early. Software
  (SwiftShader) is the safe start; no public Minecraft frame rate under it was found, so it may be slow (static forms
  only need patience, the waits must be generous).
- **Play offers, installs and runs retail Minecraft on an AVD — unknown.** No public report either way (nor of the
  Xbox sign-in inside an AVD). Google says emulators fail Play Integrity's device checks; nothing says Minecraft uses
  it. Only the owner's run can prove this — it is the decisive risk of approach A.
- **NetherNet through the emulator NAT — likely.** The emulator routes all outbound TCP+UDP; the client behind NAT is
  the normal home case and the server already advertises a reachable UDP endpoint. LAN discovery (broadcast) won't
  cross the emulator NAT, so only Play → Servers → Add Server works; the first join by IP shows a one-time
  "trust this server" prompt that the profile's `join` steps must include.
- **Alternatives** — the Windows 11 ARM VM is not clearly better (no ARM64 Bedrock build, x64 emulation, Parallels
  rates it "works with caveats", Store/Xbox sign-in problems); there is no official headless rendering client or UI
  screenshot tool (GameTest renders nothing). mcpelauncher stays excluded (terms) and its macOS line is on hold.

### Findings (non-blocking; fix during the first real run)
- **R1 — homoglyph folding differs between the runner and the checker.** `capture.py normalize()` folds a Cyrillic `р`
  before `-книга` into Latin `p`; `vision.swift words()` does not. A reviewed `expectedText` "P-книга" can then fail
  against OCR "Р-книга" in `vision check`. Use one folding in both (or a shared table), and test it.
- **R2 — the offline fixtures are not in the branch.** FINDINGS cites "six offline checks" and a synthetic navigation
  fixture, but neither the fixture generator nor a self-test is committed, so nobody can re-run them. Add a small
  `tools/client-emu/selftest.sh` (+ generated fixtures, < 1 MB) that `verify.py`/`vision check` must pass.
- **R3 — the welcome chat line is short-lived.** Chat lines fade after ~10 s; every poll is a 2400×1080 screencap + OCR
  under software rendering, and the join may stop on a resource-pack prompt. Measure it on the first run; if it misses,
  take frames in a tight loop right after the join (OCR afterwards) or open the chat screen before checking.
- **R4 — not covered yet (allowed by the brief):** check 4 (P-Chest vs vanilla chest: placed block, inventory icon,
  tooltip «P-сундук»), check 5 (sound), and the **Member view** of the book (no settings/counters, the `admin`
  lines replaced). Add a Member pass (`default-player-permission-level=member` in `scene.sh`) after the operator walk works.
- **R5 — version pinning.** Turn off Play auto-update for Minecraft on this AVD right after the install, record
  `versionName/versionCode`, and pick the BDS of exactly that build; `scene.sh` already refuses a missing BDS cache.
- **R6 — account isolation (owner decision, see Q2).** Any agent with adb can drive a signed-in Play Store. Prefer a
  dedicated Google account and a dedicated free Microsoft account for this AVD; at minimum set Play →
  Settings → Authentication → "Require authentication for purchases: For all purchases" on the AVD.
- **R7 — Play may filter the device by the GLES version it saw first.** This AVD first booted with `-gpu host`
  (GLES 3.0). If the Play listing says the device is not compatible, stop the AVD, cold-boot it once with
  `-wipe-data` and `-gpu software` (nothing of value is on it before sign-in), and sign in again.
- **R8 — speed.** If the game is too slow under SwiftShader, try `-feature GuestAngle` (`avd.sh` has no switch for it
  yet: `CLIENT_EMU_GPU` only sets `-gpu`); check that `pm list features | grep reqGl` still shows 0x30001, and keep
  the renderer in the profile id, since frames from different renderers differ.

### Decision
Approach A (Android AVD + retail Play build) is accepted as the route to try first. The task stays `blocked` on Q2.
After the owner's sign-in: Codex (or Claude) does the first real run — join, welcome, «Читать», main page in both
locales — then fixes R1–R3 and sets `state: review`; Claude then re-runs it, merges `--no-ff --signoff` into
`feat/v0.5-book-settings`, adds the ADDON-PIPELINE section, CLAUDE.md and the skill. If Play refuses the AVD or the
game doesn't render under SwiftShader, fall back to the iPad (Q1 B) or the Windows PC (Q1 C).

## Review by Claude (final, 2026-12-12) — accepted

Scope: 45aeaf3…e6034db (the retail run). **Accepted and merged into `feat/v0.5-book-settings`** (`--no-ff
--signoff`); the recipe is `docs/ADDON-PIPELINE.md` §15. The product findings went to the session fixing them on
`fix/v0.5-retail-findings` (src/ was not touched here).

### Re-run by Claude
| Check | Result |
|---|---|
| English walk on a fresh scene (`CLIENT_BDS_VERSION=1.26.70.3 scene.sh start`, `capture.py … --locale en_US --profile api35-en_US.json --stage-chests --timeout 60`) | exit 0 in 2 min 28 s, `complete: true`, the same 32 files in the same order as Codex's manifest; BDS `prank item uses 1, placed 1 (0 by held item, 0 by last item); books given 1, opened 1, chest checks 1` — identical to the report. Saved server address checked against the scene first (10.0.0.102:19155) |
| `tools/client-emu/selftest.sh` | all 6 groups PASS (planted raw key, missing words, crossing bounds, removed icon, the dropped-dot key, unreviewed/self-referential goldens, missing pages, version mismatch) |
| `audit.py` replay on the committed frames | exit 1, `rawKeyFrames` en 0 / ru 3, 53 button rows per locale, 0 possible blank icons — as reported |
| My frames vs Codex's (form region 672–1728 × 54–996) | not pixel-identical: near-identical where the panel is opaque enough (≤ 0.15 mean on 9 pages), but different where the translucent panel shows the sky (time of day was not frozen before the walk), the touch focus highlight (green button), and intermediate scroll positions (`wbw.01`, `delay.01`: swipe end varies, ~32 mean). The 3D chest crops of the EN and RU runs ARE pixel-identical (software rendering is deterministic). → goldens need frozen time from scene start, first/last viewports or alignment, a focus mask |
| Hygiene | only the task folder and `tools/client-emu/` changed; no shared file, no `src/`; every commit signed off; 69 committed PNGs ≈ 230 KB each (16 MB total, each < 1 MB); private frames, worlds, SDK/AVD (~6 GB), Pillow under the ignored `artifacts/local/` |

### Independent screenshot review (a reviewer agent, all 69 frames, measured with Pillow)
- (a) raw key in the vanilla `/give` receipt — **confirmed**, in en_US too (second line «prankc…», hidden by the
  joystick tutorial); (b) captions #AAAAAA on #C6C6C6 = 1.36:1, green «✔ 50 s» #00AA00 = 1.82:1 — **confirmed**;
  (c) **confirmed but understated**: netherite #8F727D is the lowest (3.0:1 over the sky), then lapis 3.56, copper 3.75,
  emerald 3.85, red 4.13.
- **Missed by the report**: the chest check's second line inherits the first line's green (`prankchest.inspect.prank`
  ends without `§r`, `lines()` joins with a bare `\n`) — verified in `inspect.png` and the lang file; the
  "sound off" icon `textures/ui/mute_on` is the crossed-out chat bubble; pages with "•" / "✔" switch to a thin
  non-pixel font (cause inferred); the "·" stats separator looks like a hyphen and starts the Russian second line;
  `shulker_top_purple` reads as a plain square; a few Russian phrasings are stiff. No raw keys, § codes, tofu or
  clipping inside the forms; P-Chest vs vanilla chest indistinguishable except the tooltip name; Member view correct.
- Evidence quality: a few frames were taken before the panel settled (ru `wbw.armor` 15 px right, ru `wbw.food` /
  `delay` 3 px, en `welcome` Read without its frame) — fine for review, not as goldens.

### Not covered (follow-ups)
Sound capture and loudness; approved goldens + `verify.py` pass; the custom-delay error page (`custom_invalid` not in
the profiles); Member pass as part of the runner (it was a manual adb spot check); automatic language switching
between the two runs; the double chest and the dropped P-Chest item. The local SDK/AVD live under this task folder
(paths baked into `avd.sh`/`scene.sh`) — moving them to a tool-local ignored folder is a separate change (the AVD's
`.ini` holds absolute paths). No `--client` mode was added to `tests/e2e/run.sh`: the run needs the owner's
signed-in AVD, the in-game language switch and a saved server entry, so it stays a documented manual-start tool.

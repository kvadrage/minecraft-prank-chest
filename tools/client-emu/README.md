# Bedrock rendering checks on macOS

This prototype drives a retail Android client on an ARM64 Google Play AVD. The virtual device, touch input, framebuffer capture and an isolated Bedrock server have run on the M4 Pro. Minecraft installation, joining, the in-game walkthrough and the first reviewed images await the owner's store and game sign-ins. [Evidence and alternatives](../../docs/agents/tasks/2026-11-30-client-emulation/FINDINGS.md)

## Resume on this Mac

The emulator window is **PrankChest_API35**. The owner can sign into Google Play in that window, open Mojang's Minecraft listing, check eligibility/entitlement, install it and complete Microsoft sign-in in the game. Record the title-screen version. All terminal commands below start from the repository root.

```sh
private="$PWD/docs/agents/tasks/2026-11-30-client-emulation/artifacts/local"
export PATH="$private/sdk/platform-tools:$PATH"
tools/client-emu/avd.sh start   # Only if the window is closed
```

The wrapper selects port 5570 (adb serial `emulator-5570`) and the tested `-gpu software` configuration. It also sets `hw.keyboard=yes` in the AVD config, so the Mac keyboard types into the emulator window (read at boot only). Android saves installed apps and settings on its virtual disk across starts. It cold boots without loading a Quick Boot snapshot. If a fresh device asks about USB debugging, approve this Mac in the emulator's normal Android dialog.

1. Read the game version and choose the corresponding exact BDS. Start a fresh world for each locale using `tools/client-emu/scene.sh start`. This prints the address for the game's external server entry. The checked cache is 1.26.66.1. A different client needs the matching official server. [Scene setup, commands and shutdown](SCENE.md)
2. Select the game language and calibrate a touch profile from real images. Build Vision with `swiftc -O tools/client-emu/vision.swift -o "$private/vision"`. Use the capture runner for `en_US` and `ru_RU` in their respective worlds. Keep the actual first grant, Read button, each page and its scrolled views. [Capture command and profile fields](CAPTURE.md)
3. Review independent reference PNGs at the same client version, renderer, GUI scale, touch scheme and size. In each locale's reference directory put a `profile.json` with the five fields `locale`, `versionName`, `versionCode`, `size` and `profile` copied from that reviewed capture's manifest, plus one `<page>.json` per captured page. The `images/` subdirectory holds the approved PNGs. Include HUD frames `welcome` and `read` and the separate `inspect` form. [Page specification and tolerances](VISION.md)

```sh
python3 tools/client-emu/verify.py --vision "$private/vision" \
  --captures "$private/captures" --references "$private/references" \
  > "$private/visual-report.json"
```

The verifier checks both locales, client/profile metadata, required pages and every recorded viewport, then runs bilingual OCR and form/icon comparisons. Exit 0 means the reviewed checks passed, 1 means a visual check failed, and 2 marks incomplete evidence. Keep game frames and OCR JSON under `artifacts/local/` until reviewed for names and chat.

## Recreate the SDK in another checkout

The original run used Google's macOS ARM64 command-line tools 22.0 (archive build 15859902) and the portable macOS ARM64 Eclipse Temurin 21.0.13.1+2 JRE. Download the archives from their publishers and compare their published SHA-256 values. Extract `cmdline-tools/` to `$private/sdk/cmdline-tools/latest/`, and the JRE bundle to `$private/jre/` so its executable is `Contents/Home/bin/java`. The two archive hashes used here are in the probe log. [Google downloads](https://developer.android.com/studio#command-line-tools-only) · [Temurin release](https://github.com/adoptium/temurin21-binaries/releases/tag/jdk-21.0.13.1%2B2) · [Probe log](../../docs/agents/tasks/2026-11-30-client-emulation/artifacts/device-check.txt)

```sh
export ANDROID_HOME="$private/sdk" ANDROID_USER_HOME="$private/android-user"
export ANDROID_AVD_HOME="$private/avds" JAVA_HOME="$private/jre/Contents/Home"
"$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$ANDROID_HOME" \
  platform-tools emulator 'system-images;android-35;google_apis_playstore;arm64-v8a'
tools/client-emu/avd.sh create
tools/client-emu/avd.sh start
```

The SDK manager offers its current emulator and platform tools. The probe records the tested versions. On this host the image ships the Play Store despite an optional device-definition warning from avdmanager. Check the store package, then guest GLES with `tools/client-emu/avd.sh adb shell pm list features | grep reqGl`. A suitable advertised GLES version is one prerequisite for the retail game.

## Storage and cleanup

Close the AVD window or run `tools/client-emu/avd.sh adb emu kill` to stop only this emulator. The task's SDK, JRE, AVD, archives, reports and disposable worlds live under the ignored `artifacts/local/`. After saving wanted evidence, moving that directory to Trash removes that checkout's installation, including its virtual device and sign-in state. adb also creates its normal host key under `~/.android`; other Android tools can share it.

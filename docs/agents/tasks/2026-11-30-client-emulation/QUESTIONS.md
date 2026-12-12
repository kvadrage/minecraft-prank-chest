# Questions — 2026-11-30-client-emulation

## Q1 — Which device should host the first rendering test? (for: owner; blocking: yes)

Context: This M4 Pro has no Android SDK/AVD or Windows VM app in the locations checked. The running LAN server is on 1.26.66.1. Google's Android 15 ARM64 Google Play system image alone is 1,789,211,399 bytes compressed. Full multiplayer needs the retail game. The first AVD milestone is a working touch-capable device and Play Store eligibility. Minecraft-specific rendering and the join are still open.

Options:

- A (recommended for a client rendering on this Mac). Approve the official Android Emulator, SDK tools and one ARM64 Google Play image (budget 3–5 GB of downloads, reserve 16–32 GB on disk). The command-line SDK is sufficient, so Android Studio is optional. After the AVD and normal adb work, the owner signs in to Google Play, checks eligibility and uses an existing Android entitlement or decides whether to buy the game (US listing $6.99). The owner also signs into Minecraft. No purchase is assumed.
- B. Use the already licensed iPad as the rendering device, controlled by the Mac. The owner provides the iPad and handles device pairing, Developer Mode and test-runner signing. Full Xcode would need separate installation approval. This tests the actual iPad touch HUD.
- C. Authorize a session on the existing licensed Windows PC for desktop visuals. The owner would supply the device/session and exact game version. Touch HUD coverage would need a separate demonstration.
- D. Keep the research and defer the rendering run.

Default if no answer by 2026-12-01: wait.

**Answer:** Owner selected A in chat on 2026-11-30 and authorized the Android AVD and download. Store and game sign-ins and any purchase are still owner actions.

## Q2 — Can the owner install retail Minecraft on this AVD and reach its signed-in title screen? (for: owner; blocking: yes)

Context: The visible Pixel 6 emulator PrankChest_API35 is running on the Mac. The Play Store shows its Sign in button after opening Mojang's retail listing. We verified touch input, frame capture and guest GLES 3.1. Google still controls per-device availability.

Options:

- A (recommended). In the emulator window, sign into Google Play yourself. Open Minecraft by Mojang (package com.mojang.minecraftpe). Check its eligibility and price on this device; install using your Android entitlement, or decide yourself about purchasing. If installed, open the game, complete the Microsoft sign-in yourself, leave the title screen visible and reply “ready” with the game version. Report the store message if the device is incompatible.
- B. Defer the retail run, or authorize the existing-iPad fallback from Q1.

Default if no answer by 2026-12-01: wait.

**Answer:** Owner will sign in tomorrow and asked to mark Android as the most promising candidate in the meantime (2026-11-30). Sign-in and the retail result are pending.

**Answer (2026-12-12, owner via Claude):** ready. The owner signed in to Google Play, installed retail Minecraft on PrankChest_API35 (versionName 1.26.70.3, versionCode 972607003, arm64-v8a) and signed in to Microsoft in the game; the title screen renders (`v26.70`, landscape) with `-gpu software`. Matching BDS: 1.26.70.3 (owner approved the download from minecraft.net). Auto-update for Minecraft should stay off on the AVD (owner asked to switch it off).

**Coordinator note (Claude, 2026-11-30):** for the sign-in, prefer a dedicated Google account and a dedicated free
Microsoft account for this AVD (agents can drive a signed-in Play Store through adb); at minimum set Play → Settings →
Authentication → "Require authentication for purchases: For all purchases". After the install, turn off auto-update
for Minecraft on the AVD and note the version. If Play says the device isn't compatible, see FINDINGS R7.

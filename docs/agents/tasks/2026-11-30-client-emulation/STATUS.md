---
task: 2026-11-30-client-emulation
executor: codex
state: done
branch: codex/client-emulation
base: feat/v0.5-book-settings
updated: 2026-12-12T10:30:00Z
next: none — merged into feat/v0.5-book-settings; follow-ups in FINDINGS (final review)
blocked_on: none
---

## Log (newest first)
- 2026-12-12 — Claude: removed `claude-md.patch` — all 24 lines it added are in CLAUDE.md since commit a7871f1 (checked by the coordinator session).
- 2026-12-12 — Claude: final review (English walk re-run 32/32, self-test, audit replay, independent screenshot review); accepted, merged into feat/v0.5-book-settings with ADDON-PIPELINE §15. Done.
- 2026-12-12 09:16 UTC — Ready for review. [Findings](FINDINGS.md) and [evidence](artifacts/README.md) cover 64 operator PNGs and five Russian Member screenshots. Both automated captures exited 0. Replaying the preliminary audit on the handoff PNGs returned 1 for the raw item key in three Russian HUD frames, reproducing the local JSON byte for byte. The golden comparison returned 2 pending approved references. Unit tests (98), typecheck and the expanded 54-viewport self-test passed.
- 2026-12-12 09:10–09:13 UTC — Russian tour completed with 32 frames. Checked the Member view with deop in the disposable world, restored op, quit and released TCP+UDP 19155. The two opaque inventory icons were pixel-identical. Restored English (US), disabled Minecraft auto-update on this AVD per Q2, verified the unchecked setting and returned to the title screen.
- 2026-12-12 09:08 UTC — Selected Русский and joined another fresh 1.26.70.3 world on 19155. Captured the first grant, Читать, main page and all three How pages.
- 2026-12-12 09:03–09:06 UTC — The full English repeat on a fresh scene exited 0 with 32 frames. BDS reported one book given, one opened, one P-Chest placed and one chest check. Stopped that scene. Tests passed (98 unit tests, typecheck and offline Vision fixtures).
- 2026-12-12 08:58–09:03 UTC — A delayed trust dialog timed out. Retried on the same world, calibrated the saved-server flow and added a row locator for short section names after OCR missed Ores. A private resume reached inspection but failed to finalize its manifest. Kept those frames for calibration only.
- 2026-12-12 08:51–08:57 UTC — Signed-in retail 1.26.70.3 joined prankchest-x-codex-render over NetherNet. Captured the English welcome, Read, main, sample forms and two client-placed chests. Console recorded one registered P-Chest. Stopped the calibration world. Reserved 19155 for the next runs.
- 2026-12-12 08:50 UTC — Claude: Q2 answered (ready): Microsoft sign-in done, title screen renders `v26.70` with `-gpu software` (artifacts/local/title-1.26.70.3.png). BDS 1.26.70.3 downloaded with the owner's OK via `BDS_VERSION=1.26.70.3 ALLOW_CHEATS=false tools/playtest/start.sh` → cache `tools/playtest/.data-1.26.70.3` (335 MB); the LAN server `prankchest-play` (had exited on its own, code 255, 07:56 UTC) is back up on 1.26.70.3, cheats off, joiners operator. `CLIENT_BDS_VERSION=1.26.70.3 scene.sh start` → Prank Chest 0.5.0 loaded, console answers; stopped again (no active scene). New on 1.26.70: WARN "IP prefixes in server-udp-ports are deprecated. Set server-public-ip=… and use port mappings without IP prefixes" (still works).
- 2026-12-12 — Claude: the owner signed in to Play and installed retail Minecraft on PrankChest_API35: versionName 1.26.70.3 (versionCode 972607003, arm64-v8a). Mojang's current BDS is also 1.26.70.3 (download-links API); no local cache yet (only ≤ 1.26.66.1) — download awaits the owner's OK. Microsoft sign-in in the game is next (owner).
- 2026-12-12 — Claude: the Mac keyboard did not type into the AVD (`hw.keyboard=no` from avdmanager). Set `hw.keyboard=yes`, restarted the AVD (Android now reports an alphabetic keyboard); `avd.sh start` now enforces it. Opened Play → Sign in for the owner (skipped the phone-number lookup) and typed the owner's email at their request; the password and the rest are the owner's.
- 2026-12-12 — Claude: restarted PrankChest_API35 at the owner's request (`tools/client-emu/avd.sh start`, detached; emulator-5570, booted in ~10 s, home screen, no Google account, Minecraft not installed). Still blocked on Q2: the owner signs in to Play and Minecraft in that window.
- 2026-11-30 — Claude: interim review appended to FINDINGS.md (evidence re-checked, approach A accepted to try first, R1–R8 for the first real run). Not integrated until the retail run; still blocked on Q2.
- 2026-11-30 08:30 UTC — Owner deferred sign-in until tomorrow. Android is the recommended route. Research, scene preparation, capture code and offline verification are available for handoff; retail testing awaits Q2.
- 2026-11-30 08:27 UTC — Software graphics exposes GLES 3.1. Verified ordinary adb input, PNG capture, the Play sign-in screen and HTTP from the guest to BDS. Q2 is open. Left the visible AVD running for the owner.
- 2026-11-30 08:22–08:26 UTC — Allocated then released TCP+UDP 19155 for prankchest-x-codex-render. Verified a fresh production-pack world and console response. The existing LAN server stayed up.
- 2026-11-30 08:20 UTC — Owner approved the Android AVD and download in Q1. Chose an isolated command-line SDK. No experimental BDS container or port allocated.
- 2026-11-30 08:18 UTC — The LAN server is healthy. No local AVD or Windows VM app found in standard locations. The Play image alone exceeds the download limit. Opened Q1.
- 2026-11-30 08:17 UTC — Started from the updated feature branch at 07d0228.
- 2026-11-30 — brief written by Claude Code.

# AGENTS.md — rules for AI coding agents in this repo (Codex and others)

This is the Prank Chest Minecraft Bedrock add-on. Several agents work here (Claude Code is the main developer,
Codex takes research/experiment tasks), coordinated by the owner. Read, in this order:

1. `CLAUDE.md` — the project context: architecture, versions, verified engine facts, testing. It is the shared
   source of truth for every agent, not only Claude.
2. `docs/agents/PROTOCOL.md` — how agents take tasks, report, ask, share Docker/ports and hand work back.
3. Your task folder `docs/agents/tasks/<date>-<slug>/BRIEF.md` — what to do, the limits, what done looks like.
4. `docs/ADDON-PIPELINE.md` — the development and test pipeline (§10 E2E, §11 simulated players, §13 real-client
   bots) before you build any test tooling.

Hard rules (details and reasons in PROTOCOL.md):
- Work on your own branch (`codex/<slug>` from the base the brief names). Never commit to `main`, never force-push,
  never rewrite others' commits. Sign off every commit (`git commit -s`).
- Write inside your task folder and the paths your brief allows. Changes to shared code or tooling (`src/`,
  `tests/e2e/run.sh`, `tests/e2e/bot/lib.mjs`, `CLAUDE.md`, `docs/ADDON-PIPELINE.md`) are proposals in your report
  (a patch file or a list), unless the brief says otherwise.
- Docker: never stop, restart or `docker compose down` a container you didn't start (`prankchest-bds`,
  `prankchest-play` belong to other work). Use your own container names and the ports PROTOCOL.md assigns.
  Take the E2E lock before running `tests/e2e/run.sh`.
- Never edit `tests/e2e/run.sh` while any run is going (bash reads it live).
- No purchases, no accounts, no passwords or 2FA codes, no store sign-ins: the owner does those — ask in your task's
  QUESTIONS.md and stop. Download only from official sources; ask before anything over ~1 GB or any system-level
  install (Android Studio, VMs, Homebrew casks, drivers). Nothing that breaks the Minecraft/Microsoft/Google terms
  (no cracked or mirrored APKs, no unofficial game ports, no auth bypass).
- Report faithfully: what you ran, what you saw (commands, log excerpts, screenshots), what is verified and what is
  only expected.
- Messages to the owner are in Russian; files in the repo are in English (Russian only where the file is Russian).

Useful commands: `npm test` (unit), `npm run typecheck`, `node tests/e2e/all.mjs [release|words]` (the end-to-end
tests side by side on servers of their own, ~15 min; one at a time on this Mac, a second one refuses to start),
`tests/e2e/run.sh [--smoke|--nocheats|--bots|--keep]` (headless BDS in Docker, ~10 min full), `tests/e2e/bot/setup.sh` (real-client bots), `tools/playtest/start.sh`
(LAN BDS for devices), `tools/build-mcaddon.sh`.

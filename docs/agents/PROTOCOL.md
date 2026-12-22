# Agent collaboration protocol

How the owner, Claude Code and Codex (or any other agent) share work in this repo without stepping on each other.
Plain files in git — every agent can read and write them, the owner can read them on GitHub from a phone.

## Roles
- **Owner** — decides product rules and trade-offs; does every sign-in, purchase, account and device action;
  approves anything public (releases, store pages) or large (big downloads, system installs).
- **Claude Code** — main developer and integrator: writes the briefs it hands out, reviews results, merges
  accepted work into the feature branch, keeps `CLAUDE.md` and `docs/ADDON-PIPELINE.md` current.
- **Codex** (or another agent) — executes a brief: research, experiments, prototypes, independent reviews.

## A task = a folder
```
docs/agents/tasks/<YYYY-MM-DD>-<slug>/
  BRIEF.md       the requester writes it: goal, context, limits, deliverables, done-criteria. The executor doesn't edit it.
  STATUS.md      the executor keeps it current (front matter below) — the one file to look at for "where is it".
  FINDINGS.md    the executor's report: what was tried, evidence, results, recommendation.
  QUESTIONS.md   the executor's questions for the owner/Claude; answers are written under each question.
  artifacts/     small evidence worth keeping (≤ 1 MB each: screenshots, short logs, scripts' output)
  artifacts/local/  big or private stuff — gitignored (recordings, full logs, downloaded tools)
```

`STATUS.md` starts with YAML front matter that tools and people can scan:
```yaml
---
task: 2026-11-30-client-emulation
executor: codex
state: todo | researching | experimenting | blocked | review | done | dropped
branch: codex/client-emulation
base: feat/v0.5-book-settings
updated: 2026-11-30T12:00:00Z
next: one line — what happens next
blocked_on: none | Q3 (owner) | Q4 (claude)
---
```
Below it: a short log, newest first (`- 2026-11-30 12:00 — tried X: result`).

`QUESTIONS.md` entries:
```markdown
## Q3 — <one-line question>   (for: owner | claude; blocking: yes | no)
Context: why it matters, what you found.
Options: A) … (recommended)  B) …  C) …
Default if no answer by <date>: A / wait.
**Answer:** (the owner or Claude writes here)
```

## Lifecycle
1. **Brief** — the requester creates the folder with BRIEF.md and STATUS.md (`state: todo`) on the base branch.
2. **Start** — the executor creates its branch from `base`, sets `state: researching`, commits STATUS.md.
3. **Work** — small, signed-off commits on its branch; STATUS.md updated at every phase change and at least once per
   working session; evidence into artifacts/.
4. **Blocked** — write the question (QUESTIONS.md), set `state: blocked` + `blocked_on`, commit, push, tell the owner
   in one line (Russian) what is needed, and stop that line of work (do the non-blocked parts meanwhile).
5. **Handoff** — `state: review`; FINDINGS.md complete (template below); push the branch. Claude reviews the diff and
   the findings, re-runs the key evidence, integrates what is accepted into the base branch (cherry-pick or merge
   `--no-ff --signoff`), and sets `state: done` (or back to the executor with review notes appended to FINDINGS.md).

## FINDINGS.md template
```markdown
# <task> — findings
## Answer in one paragraph (the recommendation)
## Options compared (table: option, works?, evidence, cost/setup, automation level, risks, ToS/licensing)
## What was verified (with commands and evidence) / what is only expected
## How to reproduce (exact steps, scripts in this branch)
## Proposed changes to shared files (patches or bullet lists; not applied)
## Open questions / next steps
```

## Shared resources
| Resource | Owner | Rule |
|---|---|---|
| container `prankchest-bds`, UDP 19140 (E2E, bots) | the run that holds the E2E lock | take the lock (below) before `tests/e2e/run.sh` |
| containers `prankchest-bds-<name>*` (`tests/e2e/all.mjs`, `E2E_RUN=<name>`), `prankchest-two-*` (`two_versions.mjs`) | the run that started them | one `all.mjs` at a time: it holds `/tmp/bedrock-locks/prankchest-all` by itself and refuses a second one; a single run needs a name nobody uses; not while an ordinary `run.sh` is on the same build; look at the memory first (`docker stats`), each server takes up to a gigabyte |
| container `prankchest-play`, TCP+UDP 19132 (LAN playtest for devices) | the owner / Claude | never stop it; read-only use (join it) is fine |
| ports 19150–19199, containers `prankchest-x-<agent>-*` | free for experiments | pick unused ones, list them in STATUS.md, remove them when done |
| `tests/e2e/.data-*`, `tests/e2e/.build` | E2E runs | don't edit by hand while a run is going |
| the client-emu AVD `PrankChest_API35` (`emulator-5570`, the owner's sign-ins) + its scene port TCP+UDP 19155 | one session at a time, **shared with every add-on repo on this Mac** | hold `/tmp/bedrock-locks/emulator-5570` (same `mkdir` lock, owner + date inside) for the whole session; never move or delete `docs/agents/tasks/2026-11-30-client-emulation/artifacts/local/`; leave the game as found, at its title screen and in the background (HOME): in front it takes seven cores even when idle |
| other add-on repos' containers (`<ns>-bds`, `<ns>-play`, `<ns>-x-*`) | their own sessions | never stop or reconfigure them; port 19132 is one play server at a time on this Mac |

**E2E lock** (atomic `mkdir`, same machine):
```bash
mkdir tests/e2e/.lock 2>/dev/null && echo "<agent> $(date -u +%FT%TZ) <task>" > tests/e2e/.lock/owner || { cat tests/e2e/.lock/owner; exit 1; }
# … tests/e2e/run.sh …
rm -rf tests/e2e/.lock
```
If the lock is older than 2 hours and `docker ps` shows nothing running for it, it is stale: note it in STATUS.md and
remove it.

## Safety and limits (all agents)
- Accounts, sign-ins, purchases, 2FA, store logins: owner only. Prepare everything up to that step, then ask.
- Downloads: official sources only (developer.android.com, the Google Play / Microsoft Store apps, Mojang, npm/PyPI
  for well-known packages); ask before anything over ~1 GB or a system-level install; record what was installed and
  how to remove it in FINDINGS.md.
- No cracked/mirrored game files, no unofficial ports, no bypassing authentication or the game's terms.
- Don't push to `main`; don't publish releases; don't change GitHub settings.
- Secrets never go into the repo, logs or artifacts (screenshots can show account names — crop or keep them in
  artifacts/local/).

## Cadence and messages
- The owner reads STATUS.md (and gets a one-line Russian message from the agent when it is blocked or done).
- Keep every message short: what changed, what is needed, the options.
- Claude never polls: the owner (or a notification) tells it when a task reaches `review`.

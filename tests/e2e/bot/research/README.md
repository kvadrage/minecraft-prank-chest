# Bot research scripts (2026-11-30)

One-off scripts that established how a bedrock-protocol bot connects, sees its rights and commands, answers
forms, tracks its inventory and uses items on BDS 1.26.13.1 (protocol 1.26.10) and 1.26.66.1 (1.26.60). The
verified results are in `../lib.mjs`, `../items.mjs` and docs/ADDON-PIPELINE.md §13. They talk to a running test
server (port 19140) and are not part of any test run; kept as worked examples.

- `spike*.mjs` — first connection, available commands, command output, a form
- `r*_*.mjs` — research agent: slot selection, item use in the air / on blocks, hashed block ids, forms, stacks
- `ver*_*.mjs`, `ver_lib.mjs` — the independent verification of those findings
- `inv66*.mjs`, `use66.mjs` — the protocol 1.26.60 inventory difference and item use on 1.26.66.1
- `sneak_all.mjs` (2026-12-23) — which things in the hand open a chest for somebody who sneaks: every item, on a kept
  `run.sh --bots` server. Its answer is a rule in the scripts, so it is meant to be run again after a big game update

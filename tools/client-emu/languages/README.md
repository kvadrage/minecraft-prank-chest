# Every page in every language, on the real screen

The walk (`../capture.py`) plays the book as a player does, in the game's own language, and is worth it for English
and Russian. For all the others one session is enough: a test-only pack shows the pages as finished text, one after
the other, while the game stays in whatever language it is in. Buttons the game itself draws (the submit button of
"Custom…") keep that language.

```sh
# 1. The pages: what the scripted players of a full E2E run saw, in every language of the add-on
#    (after all.mjs the log is tests/e2e/.build/run-full-1.26.71.1/e2e-1.26.71.1.log)
node tools/client-emu/languages/pages.mjs tests/e2e/.build/e2e-1.26.71.1.log \
  tests/e2e/.data-1.26.71.1/resource_packs/vanilla/texts            # … de_DE,ja_JP for some languages only
# 2. A scene with the viewer pack; join it on the emulator (../SCENE.md) and stand still
SCENE_VIEWER=1 CLIENT_BDS_VERSION=1.26.71.1 tools/client-emu/scene.sh start
# 3. Photograph (about a minute per language for 26 pages), then one sheet per language to look at. These are five
#    pages; without the numbers it takes all of them, 73 in 0.6.4. The numbers of the pages you want: pages.mjs prints them.
python3 -B tools/client-emu/languages/shoot.py "$private/languages" all 00,01,02,03,04
python3 -B tools/client-emu/languages/shoot.py --sheet de_DE de_DE.png "$private/languages"
tools/client-emu/scene.sh stop
```

`$private`, `PATH` and `PYTHONPATH` (Pillow in `$private/pylibs`) as in `../README.md`. `scene.sh console scriptevent pages:show 7` shows one page to look at by hand.

What to look for: a label or a line cut off; a button text that wraps; the thin fallback font in a language written
with Latin or Cyrillic letters (one letter the pixel font lacks changes the whole text); empty squares; a value in the
wrong place; in Chinese and Japanese a full stop alone on a row (the game has no rule against it). Message windows (the
reset question) use the game's thin font in every language, and so do Japanese, Korean and Chinese everywhere.

A line changed while the scene runs: make the pages again, copy `viewer/scripts/pages.js` over the one in the scene's
`development_behavior_packs/page_viewer/scripts/`, then `scene.sh console reload`. The game needn't leave the world.

The pack in `viewer/` never goes into the add-on: `scene.sh` copies it into the scene's world only, and `pages.js` is
made fresh each time (not in git).

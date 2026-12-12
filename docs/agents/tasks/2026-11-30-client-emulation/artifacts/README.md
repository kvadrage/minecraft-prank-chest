# Retail Android evidence · 2026-12-12

The [summary](retail/summary.json) covers two automated runs on PrankChest_API35 with retail Minecraft and BDS 1.26.70.3, production add-on 0.5.0. Each language has 32 unmodified 2400 × 1080 PNGs. The [English](retail/en_US/manifest.json) and [Russian](retail/ru_RU/manifest.json) manifests list the files in capture order. Files ending in .01 or .02 show additional scroll positions. The five [Russian Member images](retail/member-ru/) came from a separate adb spot check in the same world.

| Page | English | Russian |
|---|---|---|
| First grant | [Welcome](retail/en_US/welcome.png) · [Read](retail/en_US/read.png) | [Welcome](retail/ru_RU/welcome.png) · [Read](retail/ru_RU/read.png) |
| Main | [Top](retail/en_US/main.png) · [End](retail/en_US/main.01.png) | [Top](retail/ru_RU/main.png) · [End](retail/ru_RU/main.01.png) |
| How it works | [1](retail/en_US/how1.png) · [2](retail/en_US/how2.png) · [3](retail/en_US/how3.png) | [1](retail/ru_RU/how1.png) · [2](retail/ru_RU/how2.png) · [3](retail/ru_RU/how3.png) |
| What becomes what | [Index](retail/en_US/wbw.png) · [Ores](retail/en_US/wbw.ores.png) | [Index](retail/ru_RU/wbw.png) · [Ores](retail/ru_RU/wbw.ores.png) |
| Rules | [Safe](retail/en_US/safe.png) · [Tips](retail/en_US/tips.png) | [Safe](retail/ru_RU/safe.png) · [Tips](retail/ru_RU/tips.png) |
| Settings | [Menu](retail/en_US/settings.png) · [Reset](retail/en_US/reset.png) | [Menu](retail/ru_RU/settings.png) · [Reset](retail/ru_RU/reset.png) |
| Delay | [Presets](retail/en_US/delay.png) · [Custom](retail/en_US/delay.custom.png) | [Presets](retail/ru_RU/delay.png) · [Custom](retail/ru_RU/delay.custom.png) |
| Chests | [Tooltip](retail/en_US/prank.item.png) · [Inspection](retail/en_US/inspect.png) | [Tooltip and raw give receipt](retail/ru_RU/prank.item.png) · [Inspection](retail/ru_RU/inspect.png) |

## Replay from the repository root

Use the task-local Pillow install described in [VISION.md](../../../../../tools/client-emu/VISION.md). This audit needs only the committed frames and macOS Vision. The expected exit is 1 for the untranslated give message in three Russian HUD frames. The two capture processes exited 0. See [FINDINGS.md](../FINDINGS.md) for visual review and limits.

```sh
evidence=docs/agents/tasks/2026-11-30-client-emulation/artifacts
private="$evidence/local"
mkdir -p "$private"
swiftc -O tools/client-emu/vision.swift -o "$private/vision"
PYTHONPATH="$private/pylibs" python3 -B tools/client-emu/audit.py \
  --vision "$private/vision" --captures "$evidence/retail" > "$private/replay-audit.json"
```

Compare opaque inventory icons separately using the adjacent P-Chest and vanilla slots.

```sh
PYTHONPATH="$private/pylibs" python3 - "$evidence/retail/member-ru/chest.png" <<'PY'
import sys
from PIL import Image, ImageChops
image = Image.open(sys.argv[1]).convert("RGB")
prank = image.crop((325, 164, 455, 294))
vanilla = image.crop((465, 164, 595, 294))
assert ImageChops.difference(prank, vanilla).getbbox() is None
PY
```

Raw logs, store screens after sign-in, unreviewed attempts and worlds belong in the ignored local directory. The two older Android screenshots in this folder document device setup before sign-in.

# Fresh LAN world for a first-join capture

Run one new world per language. Prank Chest gives its welcome book to the first eligible Operator once per world. Choose **English (US)** or **Русский** in the game before joining so the grant message is captured in the intended language. Use the same entry in the game's server list for both runs.

```sh
CLIENT_BDS_VERSION=1.26.70.3 tools/client-emu/scene.sh start
# The script prints the Mac LAN address and port after the add-on loads.
tools/client-emu/scene.sh console 'scriptevent prankchest:status'
docker logs --tail 12 prankchest-x-codex-render
```

In Minecraft, open **Play → Servers** and scroll to the bottom and select **My servers → PrankRender**. If adding it for the first time, scroll to the bottom of Servers, tap **Add Server** and enter the printed Mac LAN address and port **19155**. The English client joined via **Add and play → Proceed → Trust and Join**. A separate resource-pack prompt can depend on the client cache. The tested join went directly into the game.

The world starts in Creative with cheats enabled and gives authenticated players Operator permissions. Start capturing before the join completes. The add-on checks for the welcome grant 40 ticks after initial spawn and the HUD message fades. Capture the hotbar and welcome, select the book, aim clear of blocks and tap **Read / Читать**. On the tested AVD, a stationary 145 ms press (`adb -s emulator-5570 shell input swipe X Y X Y 145`, substituting the button coordinates) registered reliably. Both languages completed the [API35 walkthrough](CAPTURE.md) on 1.26.70.3.

If a saved entry stops connecting, compare its address to the one printed at scene startup. A Mac LAN address can change after switching networks. To confirm that a player reached this world, send `tools/client-emu/scene.sh console list` and read its reply with `docker logs --tail 12 prankchest-x-codex-render`. Keep player names in local evidence. After joining, `scriptevent prankchest:status` reports books given and opened.

For a fixed scene, console commands such as `time set day`, `gamerule dodaylightcycle false` and `weather clear` work in this world. Give the player `prankchest:prank_chest` and `minecraft:chest` to compare inventory and placement. Place each chest using the game client so the add-on sees the P-Chest placement event. Use the same camera and facing for both captures, with a gap to prevent a double chest. For subsequent navigation, `prankchest:book @a` gives a replacement book in the disposable world. That command produces a different chat message from the welcome.

```sh
tools/client-emu/scene.sh stop
# Select the other game language, then start again to get a fresh first grant.
CLIENT_BDS_VERSION=1.26.70.3 tools/client-emu/scene.sh start
```

## Server and storage

- With `CLIENT_BDS_VERSION=1.26.70.3`, the script uses `tools/playtest/.data-1.26.70.3/` and the cached Linux/amd64 image `itzg/minecraft-bedrock-server:latest`. The wrapper's default is still 1.26.66.1. For another NetherNet build, set the exact four-part version. Set `CLIENT_BDS_CACHE` if the unpacked official server and `bedrock_server-<version>` are in a different directory. If the Mac has multiple LAN interfaces, pass the advertised IPv4 address as the argument after `start`.
- Each start clones distribution files into a new `world-*` directory under the task's gitignored `artifacts/local/scenes/`. It copies the checkout's production BP/RP, creates their world assignments from the manifests and starts a fresh seeded flat world. The only container name is `prankchest-x-codex-render`, with TCP and UDP 19155. Console and stop target the saved full container ID and check its ownership label.
- Stop sends the BDS console command `stop`, waits for shutdown, saves `server.log` in that run's directory and removes the container. To reclaim space, move completed `world-*` directories to the Trash. Keep raw logs and player identities local.

## Verified on this Mac, 2026-11-30

| Check | Result |
|---|---|
| Startup | From version log to add-on init, ~5.3 s. BDS logged `Version: 1.26.66.1`, `Signed in to signaling service successfully`, `Server started.` and `[PrankChest] v0.5.0 loaded — 0 prank chest(s), delay 1000 ticks`. |
| Packs | Both copied directories matched the source via `diff -qr`. World assignments named BP `e39612b7-1e67-4fc8-a292-de4d26796ffc` and RP `084bec7c-e550-4a0c-ae13-a9afdd97ff7e`, both at 0.5.0. The BP appeared in the BDS pack stack. In-game RP delivery requires a client. |
| Networking | BDS logged `transport=nethernet`, `online-mode=true` and the advertised LAN UDP port. Docker published 19155/tcp and 19155/udp. HTTP GET / returned 404 through loopback and the Mac's LAN address. These requests test the TCP listener. Gameplay UDP requires a negotiated client session. |
| Console | `scriptevent prankchest:status` yielded the add-on's counters, including `books given 0, opened 0`. `list` returned `0/10 players online`. The first prototype only echoed input on a pseudo-terminal. A FIFO for BDS stdin produced both command replies. |
| Cleanup and size | Final log ended with `Quit correctly`. The container was removed. The cloned run directory measured 328 MiB with `du -sh`, including the server, both packs and the 32 KiB world directory. APFS clones share blocks with the local cache. |

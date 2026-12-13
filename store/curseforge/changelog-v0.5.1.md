**0.5.1: the P-Book**

- **P-Book:** an in-game guide that looks like a normal written book. It covers how it works, what becomes what (always matching your game version), what's never touched, and tips, in English or Russian. The world's host gets one automatically; operators give more with `/prankchest:book <player>`.
- **Settings for operators:** the delay (a preset from 10 s to 20 min, or any time from 1 s to 24 h) and the downgrade sound. The sound is now "item broke", off by default; when it's on, everyone nearby hears it (0.4 always played a quiet click).
- **Chest check:** operators tap a chest with the book to see if it's a P-Chest and when the next change comes. For other players, tapping a chest with the book just opens it.
- **Operator commands, no cheats needed:** `/prankchest:book`, `/prankchest:settings`, `/prankchest:delay`, `/prankchest:sound`, `/prankchest:status`, `/prankchest:scan`.
- **Fixes:** after a world load, a double chest across a chunk border no longer pranks items that should stay safe. On 1.21.100 an iron sword now becomes a stone sword instead of an experimental copper one that vanished. On a dedicated server, the `/give` message now says P-Chest instead of `prankchest.item.prank_chest`.
- **Now needs Bedrock 1.21.100 or newer.**

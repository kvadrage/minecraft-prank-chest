import { createClient } from "bedrock-protocol";
import { execFileSync } from "node:child_process";
const c = createClient({ host: "127.0.0.1", port: 19140, username: "BotInv", offline: true, version: "1.26.60", raknetBackend: "jsp-raknet", skipPing: true });
const names = new Map();
c.on("packet", (p) => { const n = p.data?.name; if (!n) return; names.set(n, (names.get(n) ?? 0) + 1);
  if (/inventory|item_registry|player_hotbar|mob_equipment|creative_content/.test(n)) {
    const s = JSON.stringify(p.data.params, (k, v) => typeof v === "bigint" ? String(v) : v);
    console.log("PKT", n, s.slice(0, n === "item_registry" ? 200 : 700));
  } });
c.on("spawn", () => {
  c.queue("serverbound_loading_screen", { type: 2 });
  setTimeout(() => execFileSync("../bds-cmd.sh", ["prankchest:book BotInv"]), 1500);
  setTimeout(() => execFileSync("../bds-cmd.sh", ["give BotInv minecraft:dirt 5"]), 2500);
  setTimeout(() => { console.log("NAMES", JSON.stringify([...names])); c.close(); process.exit(0); }, 6000);
});
setTimeout(() => process.exit(1), 40000);

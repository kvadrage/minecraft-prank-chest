import { createClient } from "bedrock-protocol";
const version = process.argv[2] ?? "1.26.10";
const name = process.argv[3] ?? "BotSpike";
const c = createClient({ host: "127.0.0.1", port: 19140, username: name, offline: true, version, raknetBackend: "jsp-raknet", skipPing: true, connectTimeout: 20000 });
const seen = new Map();
c.on("packet", (p) => { const n = p.data?.name; if (n) seen.set(n, (seen.get(n) ?? 0) + 1); });
c.on("error", (e) => console.log("ERROR", String(e)));
c.on("kick", (k) => console.log("KICK", JSON.stringify(k)));
c.on("disconnect", (d) => console.log("DISCONNECT", JSON.stringify(d).slice(0, 300)));
c.on("available_commands", (p) => {
  const names = p.command_data?.map((x) => x.name) ?? [];
  console.log("AVAILABLE", names.length, names.filter((n) => n.includes("prank")).join(","), names.slice(0, 10).join(","));
});
c.on("text", (p) => console.log("TEXT", JSON.stringify(p).slice(0, 300)));
c.on("command_output", (p) => console.log("CMDOUT", JSON.stringify(p).slice(0, 400)));
c.on("modal_form_request", (p) => console.log("FORM", JSON.stringify(p).slice(0, 600)));
c.on("spawn", () => {
  console.log("SPAWNED");
  const send = (cmd) => c.queue("command_request", { command: cmd, origin: { type: "player", uuid: c.profile?.uuid ?? "", request_id: "", player_entity_id: 0n }, internal: false, version: "latest" });
  setTimeout(() => { try { send("/prankchest:status"); } catch (e) { console.log("SEND ERR", String(e)); } }, 2000);
  setTimeout(() => { console.log("PACKETS", JSON.stringify([...seen])); c.close(); process.exit(0); }, 6000);
});
setTimeout(() => { console.log("TIMEOUT; packets:", JSON.stringify([...seen])); process.exit(1); }, 40000);

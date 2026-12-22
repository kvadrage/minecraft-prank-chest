// node --import ./hooks.mjs …: the add-on's scripts get the stand-ins instead of the game's modules.
import { registerHooks } from "node:module";
const OURS = { "@minecraft/server": new URL("./server.mjs", import.meta.url).href, "@minecraft/server-ui": new URL("./server-ui.mjs", import.meta.url).href };
registerHooks({ resolve: (name, context, next) => (OURS[name] ? { url: OURS[name], shortCircuit: true } : next(name, context)) });

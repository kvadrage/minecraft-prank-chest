// Loaded before main.js, so its listener hears a tap first: whoever comes with a bone isn't bitten.
import { world } from "@minecraft/server";
export const first = { tap: undefined };
world.beforeEvents.playerInteractWithBlock.subscribe((ev) => first.tap?.(ev));

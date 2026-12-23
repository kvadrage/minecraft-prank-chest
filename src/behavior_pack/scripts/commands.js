// Slash commands /prankchest:… — operators only, and they work WITHOUT cheats
// (cheatsRequired: false), so using them never turns achievements off.
//
//   /prankchest:book [player]       give the P-Book (to yourself or to a player)
//   /prankchest:settings            open the settings
//   /prankchest:delay [n] [s|m|h]   show / set the delay: 90, 1.5, 2 m, 1.5 h (1 s – 24 h)
//   /prankchest:sound [on|off]      show / set the downgrade sound (item break; off by default)
//   /prankchest:status              counters (English, like /scriptevent prankchest:status)
//   /prankchest:scan [radius]       chests around you: PRANK = P-chest, BITING = P-chomper, SHUFFLING = P-shuffler
//
// The callbacks run in restricted (read-only) mode: anything that changes the world or shows a
// form goes through system.run. Players get translated chat messages; the server console gets
// the English `message` of the result.
// /scriptevent prankchest:* stays as well (server console, tests; needs cheats in a world).
// Parameters: the command parser splits text at ":" and reads "30" as a number, so a String
// parameter can't take "1:30" or "30" — the delay is a Float plus an optional unit enum.
//
// Two versions of the add-on in one world: the upper one in the list gets the commands, and it may be the one that
// does nothing (versions.js). Then every command explains that instead.

import { system, CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus, CustomCommandSource } from "@minecraft/server";

/**
 * @typedef {{
 *   giveBook: (player: any, by?: any) => boolean,
 *   openSettings: (player: any) => void,
 *   setDelay: (ticks: number, player?: any) => void,
 *   setSound: (on: boolean, player?: any) => void,
 *   delayUsage: (player: any) => void,
 *   soundState: (player: any) => void,
 *   status: () => string,
 *   scan: (player: any, radius: number) => string,
 *   delayFromAmount: (amount: number, unit?: string) => { ticks: number } | { error: "format" | "range" },
 *   units: string[],
 *   delayText: (ticks: number) => string,
 *   currentDelay: () => number,
 *   currentSound: () => boolean,
 *   errorMessage: (player: any, key: string) => void,
 *   isAdmin: (player: any) => boolean,
 *   asleep: () => boolean,
 *   asleepText: () => string,
 *   tellAsleep: (player: any) => void,
 * }} CommandHandlers
 */

const NS = "prankchest";
const ONOFF = `${NS}:onoff`;
const UNIT = `${NS}:unit`;

/** The command definitions as registered (the E2E tests check their permission and cheats flags). */
export const REGISTERED = [];

const ok = (message) => ({ status: CustomCommandStatus.Success, message });
const fail = (message) => ({ status: CustomCommandStatus.Failure, message });

/** The player who ran the command, if a player did (for an NPC button: the player who clicked it). */
function playerOf(origin) {
    const e = origin.sourceType === CustomCommandSource.NPCDialogue ? origin.initiator : (origin.sourceEntity ?? origin.initiator);
    try {
        return e && e.typeId === "minecraft:player" ? e : undefined;
    } catch {
        return undefined;
    }
}

/**
 * @param {any} registry StartupEvent.customCommandRegistry
 * @param {CommandHandlers} h
 * @returns {string[]} what could not be registered (another version of the add-on has it)
 */
export function registerCommands(registry, h) {
    /** @type {string[]} */
    const failed = [];
    const attempt = (what, fn) => {
        try {
            fn();
        } catch (e) {
            failed.push(`${what}: ${e}`);
        }
    };
    attempt(ONOFF, () => registry.registerEnum(ONOFF, ["on", "off"]));
    attempt(UNIT, () => registry.registerEnum(UNIT, h.units));
    const base = { permissionLevel: CommandPermissionLevel.GameDirectors, cheatsRequired: false };
    // Our own check on top of permissionLevel: a command a script runs "as" a player is not held to
    // that player's level (E2E: a Member's Entity.runCommand went through). Only commands with a
    // player as the source are checked; consoles, command blocks and NPC buttons set up by
    // operators pass.
    const register = (def, cb) => attempt(def.name, () => (REGISTERED.push(def), registry.registerCommand(def, (origin, ...args) => {
        const p = origin.sourceType === CustomCommandSource.NPCDialogue ? undefined : playerOf(origin);
        if (p && !h.isAdmin(p)) {
            system.run(() => h.errorMessage(p, "prankchest.cmd.no_access"));
            return fail(undefined);
        }
        if (h.asleep()) {
            if (p) system.run(() => h.tellAsleep(p));
            return fail(p ? undefined : h.asleepText());
        }
        return cb(origin, ...args);
    })));

    register(
        { ...base, name: `${NS}:book`, description: "Give the P-Book (Prank Chest guide and settings)",
            optionalParameters: [{ name: "player", type: CustomCommandParamType.PlayerSelector }] },
        (origin, targets) => {
            const self = playerOf(origin);
            // only an omitted parameter means "me" — a selector that matched nobody gives nothing
            const list = targets === undefined ? (self ? [self] : []) : Array.isArray(targets) ? targets : [targets];
            if (!list.length) return fail(targets === undefined ? "No player: run it as a player, or name one (/prankchest:book <player>)." : "No player matched.");
            system.run(() => {
                for (const p of list) h.giveBook(p, self);
            });
            return ok(self ? undefined : `P-Book for ${list.length} player(s) (a full inventory gets it when there is room)`);
        },
    );

    register(
        { ...base, name: `${NS}:settings`, description: "Open the Prank Chest settings" },
        (origin) => {
            const p = playerOf(origin);
            if (!p) return fail("Run it as a player (or use /prankchest:delay and /prankchest:sound).");
            system.run(() => h.openSettings(p));
            return ok(undefined);
        },
    );

    register(
        { ...base, name: `${NS}:delay`, description: "Show or set the Prank Chest delay: 90, 1.5, 2 m, 1.5 h (1 s to 24 h)",
            optionalParameters: [{ name: "time", type: CustomCommandParamType.Float }, { name: UNIT, type: CustomCommandParamType.Enum }] },
        (origin, amount, unit) => {
            const p = playerOf(origin);
            if (amount === undefined) {
                if (p) system.run(() => h.delayUsage(p));
                return ok(p ? undefined : `delay = ${h.delayText(h.currentDelay())} (${h.currentDelay()} ticks)`);
            }
            const r = h.delayFromAmount(Number(amount), unit ?? "s");
            if ("error" in r) {
                if (p) system.run(() => h.errorMessage(p, `prankchest.delay.error.${r.error}`));
                return fail(p ? undefined : r.error === "range" ? "From 1 second to 24 hours." : "Examples: 90, 1.5, 2 m, 1.5 h.");
            }
            system.run(() => h.setDelay(r.ticks, p));
            return ok(p ? undefined : `delay set to ${h.delayText(r.ticks)} (${r.ticks} ticks)`);
        },
    );

    register(
        { ...base, name: `${NS}:sound`, description: "Show or set the Prank Chest downgrade sound (item break)",
            optionalParameters: [{ name: ONOFF, type: CustomCommandParamType.Enum }] },
        (origin, state) => {
            const p = playerOf(origin);
            if (state !== "on" && state !== "off") {
                if (p) system.run(() => h.soundState(p));
                return ok(p ? undefined : `downgrade sound ${h.currentSound() ? "on" : "off"}`);
            }
            system.run(() => h.setSound(state === "on", p));
            return ok(p ? undefined : `downgrade sound ${state}`);
        },
    );

    register(
        { ...base, name: `${NS}:status`, description: "Prank Chest counters" },
        () => ok(h.status()),
    );

    register(
        { ...base, name: `${NS}:scan`, description: "List the chests around you: PRANK = P-chest, BITING = P-chomper, SHUFFLING = P-shuffler",
            optionalParameters: [{ name: "radius", type: CustomCommandParamType.Integer }] },
        (origin, radius) => {
            const p = playerOf(origin);
            if (!p) return fail("Run it as a player.");
            return ok(h.scan(p, Math.min(16, Math.max(1, Number.isInteger(radius) ? radius : 8))));
        },
    );
    return failed;
}

// Where a chest stands, as text: "<dimension id>|x|y|z", e.g. "minecraft:overworld|12|-60|5". No Minecraft imports.

export function makeKey(dimId, x, y, z) {
    return `${dimId}|${Math.floor(x)}|${Math.floor(y)}|${Math.floor(z)}`;
}

/** @returns {{ dimId: string, x: number, y: number, z: number } | undefined} undefined = not a key */
export function parseKey(key) {
    const parts = key.split("|");
    if (parts.length !== 4) return undefined;
    const [dimId, xs, ys, zs] = parts;
    const x = Number(xs), y = Number(ys), z = Number(zs);
    if (!dimId || !Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z)) return undefined;
    return { dimId, x, y, z };
}

/** The tick (0 … every - 1) in which this chest is looked at: spread, so that they don't all come in the same one. */
export function phaseOf({ x, y, z }, every) {
    return (((x * 7 + y * 13 + z * 31) % every) + every) % every;
}

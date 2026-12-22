// The chests of this add-on — pure data, no Minecraft imports.
//
// Each of them is a real vanilla chest with one bad habit. In the world they can't be told apart (that's the joke): what
// differs is the item that places them and what the script remembers about the block. Whatever is placed by one of these
// items comes back as that item when it is broken or blown up, and takes its habit along when a piston moves it.
//
// A new kind = one line here, its item and recipe, its texts and its habit.

/** @typedef {"worse"} Kind */

/** @type {Record<Kind, { item: string }>} */
export const KINDS = {
    worse: { item: "prankchest:prank_chest" }, // P-Chest: what is put in gets worse after a while
};

/** @type {Map<string, Kind>} */
const BY_ITEM = new Map(Object.entries(KINDS).map(([kind, k]) => [k.item, /** @type {Kind} */ (kind)]));

/**
 * Which of our chests does this item place?
 * @param {string | undefined} typeId
 * @returns {Kind | undefined} undefined = none of ours
 */
export function kindOfItem(typeId) {
    return typeId === undefined ? undefined : BY_ITEM.get(typeId);
}

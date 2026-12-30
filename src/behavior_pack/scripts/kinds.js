// The chests of this add-on — pure data, no Minecraft imports.
//
// Each of them is a real vanilla chest with one bad habit. In the world they can't be told apart (that's the joke): what
// differs is the item that places them and what the script remembers about the block. Whatever is placed by one of these
// items comes back as that item when it is broken or blown up, and takes its habit along when a piston moves it.
//
// A new kind = one line here, its item and recipe, its texts and its habit.

/** @typedef {"worse" | "bite" | "shuffle"} Kind */

/** name = the item's name: a lang key that reads as the English name (the server prints it as it is). */
/** @type {Record<Kind, { item: string, name: string }>} */
export const KINDS = {
    worse: { item: "prankchest:prank_chest", name: "P-Chest" }, // what is put in gets worse after a while
    bite: { item: "prankchest:biting_chest", name: "P-Chomper" }, // bites whoever taps it
    shuffle: { item: "prankchest:shuffle_chest", name: "P-Shuffler" }, // rearranges what lies in it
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

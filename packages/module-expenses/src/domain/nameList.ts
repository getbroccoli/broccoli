/** Most names a sentence spells out. */
const MAX_NAMED = 3;

const LISTS = {
  conjunction: new Intl.ListFormat("en-GB", { type: "conjunction" }),
  disjunction: new Intl.ListFormat("en-GB", { type: "disjunction" }),
};

/** Names in a sentence, "Ana, Ben, Cat and 2 more", joined with "and" or, as a disjunction, "or". */
export function nameList(names: readonly string[], type: keyof typeof LISTS): string {
  const more = names.length - MAX_NAMED;
  return LISTS[type].format([...names.slice(0, MAX_NAMED), ...(more > 0 ? [`${more} more`] : [])]);
}

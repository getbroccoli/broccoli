import type { LabelColour } from "@/__generated__/graphql";

export const COLOUR_CLASSES: Record<LabelColour, string> = {
  GREY: "bg-muted text-foreground",
  RED: "bg-red-100 text-red-900",
  ORANGE: "bg-orange-100 text-orange-900",
  YELLOW: "bg-yellow-100 text-yellow-900",
  GREEN: "bg-green-100 text-green-900",
  TEAL: "bg-teal-100 text-teal-900",
  BLUE: "bg-blue-100 text-blue-900",
  PURPLE: "bg-purple-100 text-purple-900",
  PINK: "bg-pink-100 text-pink-900",
  BROWN: "bg-stone-200 text-amber-950",
};

/** The solid dot of each colour, as the swatches of a new label show them. */
export const SWATCH_CLASSES: Record<LabelColour, string> = {
  GREY: "bg-muted-foreground",
  RED: "bg-red-500",
  ORANGE: "bg-orange-500",
  YELLOW: "bg-yellow-500",
  GREEN: "bg-green-600",
  TEAL: "bg-teal-600",
  BLUE: "bg-blue-500",
  PURPLE: "bg-purple-500",
  PINK: "bg-pink-500",
  BROWN: "bg-amber-800",
};

export const LABEL_COLOURS = Object.keys(COLOUR_CLASSES) as LabelColour[];

/** How many colours a new label's swatches offer, as their design shows. */
const NEW_LABEL_COLOURS = 6;

/**
 * The colours a new label may start on: the ones no label uses first, so a new label rarely
 * repeats another's, then the rest, six in all.
 */
export function labelColoursForNew(usedColours: readonly LabelColour[]): LabelColour[] {
  const used = new Set(usedColours);
  const free = LABEL_COLOURS.filter((colour) => !used.has(colour));
  const taken = LABEL_COLOURS.filter((colour) => used.has(colour));
  return [...free, ...taken].slice(0, NEW_LABEL_COLOURS);
}

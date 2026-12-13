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

export const LABEL_COLOURS = Object.keys(COLOUR_CLASSES) as LabelColour[];

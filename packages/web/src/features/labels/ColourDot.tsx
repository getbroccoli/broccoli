import { cn } from "@getbroccoli/web-sdk/ui";

import type { LabelColour } from "@/__generated__/graphql";

import { SWATCH_CLASSES } from "./labelColours";

type Props = { colour: LabelColour; className?: string };

/** A colour's dot, hidden from a screen reader: the text beside it says what matters. */
export function ColourDot({ colour, className }: Props) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-2 shrink-0 rounded-full align-middle",
        SWATCH_CLASSES[colour],
        className,
      )}
    />
  );
}

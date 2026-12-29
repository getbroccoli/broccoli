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
        // Centred on capital letters; align-middle centres on small ones and sits too low.
        "inline-block size-2 shrink-0 rounded-full align-[calc(0.35em-0.25rem)]",
        SWATCH_CLASSES[colour],
        className,
      )}
    />
  );
}

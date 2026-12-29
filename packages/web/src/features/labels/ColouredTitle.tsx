import { cn } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import type { LabelColour } from "@/__generated__/graphql";

import { SWATCH_CLASSES } from "./labelColours";

type Props = { colour: LabelColour | null | undefined; children: ReactNode };

/** A record's title after the dot of its colour; a title without a colour stays as it is. */
export function ColouredTitle({ colour, children }: Props) {
  if (!colour) return children;
  return (
    <span>
      <ColourDot colour={colour} className="mr-1.5" />
      {children}
    </span>
  );
}

/** A colour's dot, hidden from a screen reader: the text beside it says what matters. */
export function ColourDot({ colour, className }: { colour: LabelColour; className?: string }) {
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

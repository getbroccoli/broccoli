import { cn } from "@getbroccoli/web-sdk/ui";

import type { LabelColour } from "@/__generated__/graphql";

import { COLOUR_CLASSES } from "./labelColours";

type Props = {
  name: string;
  colour: LabelColour;
  /** Shown after the name, such as that the label is archived. */
  note?: string;
};

/** A label as a chip in its colour, drawn from the values a caller has rather than the cache. */
export function LabelChipView({ name, colour, note }: Props) {
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium",
        COLOUR_CLASSES[colour],
      )}
    >
      <span className="[overflow-wrap:anywhere]">
        {name}
        {note && ` · ${note}`}
      </span>
    </span>
  );
}

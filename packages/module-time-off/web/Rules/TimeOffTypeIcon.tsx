import { cn } from "@getbroccoli/web-sdk/ui";

import type { TimeOffTypeColour, TimeOffTypeIcon as IconName } from "../__generated__/graphql";

import { ICONS, tileStyle } from "./timeOffTypeLook";

type Props = {
  icon: IconName;
  colour: TimeOffTypeColour;
  /** As big as the other drawers' header icons. */
  large?: boolean;
};

/** A time off type's icon on its colour; decorative, since the type's name sits beside it. */
export function TimeOffTypeIcon({ icon, colour, large = false }: Props) {
  const Glyph = ICONS[icon];
  return (
    <span
      aria-hidden
      className={cn("grid shrink-0 place-items-center rounded-lg", large ? "size-10" : "size-8")}
      style={tileStyle(colour)}
    >
      <Glyph size={large ? 20 : 18} weight="duotone" />
    </span>
  );
}

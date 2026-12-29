import type { ReactNode } from "react";

import type { LabelColour } from "@/__generated__/graphql";

import { ColourDot } from "./ColourDot";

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

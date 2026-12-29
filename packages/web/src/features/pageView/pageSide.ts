import { createContext } from "react";

/** Whether a part sits in the page's side column, where a form shows its fields as rows. */
export const PageSide = createContext(false);

/**
 * Side rows: each field's label in a fixed column with its value beside it, and its error and save
 * note under the value. A flag keeps its box beside its label. A form after another keeps the gap
 * its rows have, so a field with its own action reads as one of them.
 */
export const SIDE_ROW_CLASSES = [
  "gap-3 [.side-rows+&]:-mt-3 side-rows",
  "[&>div>.grid:not(:has([data-slot=checkbox]))]:grid-cols-[8rem_minmax(0,1fr)]",
  "[&>div>.grid:not(:has([data-slot=checkbox]))]:items-baseline",
  "[&>div>.grid:not(:has([data-slot=checkbox]))]:gap-x-3",
  "[&>div>.grid:not(:has([data-slot=checkbox]))>*:first-child]:text-muted-foreground",
  "[&_[data-slot=label]]:leading-snug", // A label often takes two lines in the narrow column.
  "[&>div>.grid:not(:has([data-slot=checkbox]))>*:not(:first-child)]:col-start-2",
  "[&>div>.grid:has([data-slot=checkbox])_label]:text-muted-foreground",
  "[&>div:not(:has([data-slot=checkbox],>fieldset))>[aria-live]]:pl-[calc(8rem_+_0.75rem)]",
].join(" ");

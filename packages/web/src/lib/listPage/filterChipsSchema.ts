import { MAX_LIST_FILTERS } from "@getbroccoli/web-sdk/pages";
import { filterChipSchema } from "@getbroccoli/web-sdk/ui";
import { z } from "zod";

/** A list's filter chips in the URL: a broken chip is left out, never an error. */
export const filterChipsSchema = z
  .array(z.unknown())
  .default([])
  .catch([])
  .transform((chips) =>
    chips
      .flatMap((chip) => {
        const parsed = filterChipSchema.safeParse(chip);
        return parsed.success ? [parsed.data] : [];
      })
      .slice(0, MAX_LIST_FILTERS),
  );

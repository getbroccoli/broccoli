import { expect, test } from "vitest";

import { manufacturersIn } from "./setupChoices";
import { MANUFACTURER_EXAMPLES } from "./suchAs";

test("every manufacturer to tick says what its models are", () => {
  for (const [category, examples] of Object.entries(MANUFACTURER_EXAMPLES)) {
    expect(Object.keys(examples)).toEqual(manufacturersIn(category));
  }
});

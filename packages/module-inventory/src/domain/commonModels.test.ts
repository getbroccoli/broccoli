import { expect, test } from "vitest";

import { COMMON_MODELS } from "./commonModels";

test("offers no two models under one name in any case", () => {
  const names = COMMON_MODELS.map(({ name }) => name.toLowerCase());

  expect(new Set(names).size).toBe(names.length);
});

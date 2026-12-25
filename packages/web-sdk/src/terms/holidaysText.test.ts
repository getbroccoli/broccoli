import { expect, test } from "vitest";

import { holidaysOf } from "./holidaysText";

test("UK holidays are bank holidays, others public holidays", () => {
  expect(holidaysOf("GB-SCT", "Scotland")).toBe("Scotland bank holidays");
  expect(holidaysOf("DE-BE", "Germany – Berlin")).toBe("Germany – Berlin public holidays");
});

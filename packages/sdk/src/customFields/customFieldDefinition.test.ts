import { expect, it } from "vitest";

import { customFieldDeclarationSchema } from "./customFieldDefinition";

it("accepts an option id with capitals after its first letter", () => {
  const parsed = customFieldDeclarationSchema.parse({
    id: "custom.tShirtSize",
    on: "employee",
    type: "choice",
    label: "T-shirt size",
    position: 10,
    options: [{ id: "extraLarge", label: "Extra large", position: 1 }],
  });

  expect(parsed.options.map(({ id }) => id)).toEqual(["extraLarge"]);
});

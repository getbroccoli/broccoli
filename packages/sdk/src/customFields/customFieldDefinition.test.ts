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

it("keeps a declared rule", () => {
  const rule = { field: "acme.rightToWork", values: ["visa"] };

  expect(customFieldDeclarationSchema.parse({ ...DECLARATION, shownWhen: rule }).shownWhen).toEqual(
    rule,
  );
});

it("refuses a rule without values", () => {
  const shownWhen = { field: "acme.rightToWork", values: [] };

  expect(customFieldDeclarationSchema.safeParse({ ...DECLARATION, shownWhen }).success).toBe(false);
});

it("refuses a rule on the field itself", () => {
  const shownWhen = { field: "acme.visaExpiry", values: ["visa"] };

  expect(customFieldDeclarationSchema.safeParse({ ...DECLARATION, shownWhen }).success).toBe(false);
});

const DECLARATION = {
  id: "acme.visaExpiry",
  on: "Employee",
  type: "date",
  label: "Visa expiry",
  position: 10,
} as const;

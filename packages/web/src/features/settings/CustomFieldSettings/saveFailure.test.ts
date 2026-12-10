import { expect, it } from "vitest";

import { footerErrorMessage } from "./saveFailure";

it("says why the field was refused when the server names its reason", () => {
  const message = footerErrorMessage(
    {
      __typename: "ConflictError",
      message: "Records or their history hold values of this field, so it stays sensitive.",
    },
    null,
    { label: "Salary band", record: "People" },
  );

  expect(message).toBe(
    "Records or their history hold values of this field, so it stays sensitive.",
  );
});

import { expect, it } from "vitest";

import { agentTokenAreas } from "./agentTokenText";

it("says a token can publish beside its sandboxes, not beside its last area", () => {
  const text = agentTokenAreas(
    {
      areas: [
        { id: "sandboxes", access: "READ_AND_WRITE" },
        { id: "employees", access: "READ_ONLY" },
      ],
      permissions: ["PUBLISH"],
    },
    [
      { id: "employees", name: "People" },
      { id: "sandboxes", name: "Sandboxes" },
    ],
  );

  expect(text).toBe("Sandboxes · Read and write · Can publish, People · Read only");
});

it("names an area by its id once its module is off", () => {
  const areas = [{ id: "expenses", access: "READ_ONLY" as const }];

  expect(agentTokenAreas({ areas, permissions: [] }, [])).toBe("expenses · Read only");
});

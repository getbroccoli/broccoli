import { expect, it } from "vitest";

import { agentActivityLabel } from "./agentActivityLabel";

it.each([
  ["show_approval", "Showed you an approval"],
  ["decide_approval", "Your decision on the card"],
  ["sandbox_module_guide", "Read the module guide"],
])("describes %s in the person's activity", (tool, label) => {
  expect(agentActivityLabel({ tool })).toBe(label);
});

it("shows how many tasks the agent listed", () => {
  expect(agentActivityLabel({ tool: "list_my_tasks", resultCount: 3 })).toBe(
    "Listed your tasks · 3 found",
  );
});

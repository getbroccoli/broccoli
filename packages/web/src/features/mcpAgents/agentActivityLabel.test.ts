import { expect, it } from "vitest";

import { agentActivityAgent, agentActivityLabel } from "./agentActivityLabel";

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

it("names the person and the token for a token's call", () => {
  expect(agentActivityAgent({ clientName: null, tokenName: "Factory" }, "Sam")).toBe(
    "Sam via Factory",
  );
});

it("names the connected agent for its call", () => {
  expect(agentActivityAgent({ clientName: "Claude Code", tokenName: null }, "Sam")).toBe(
    "Claude Code",
  );
});

it("names an agent that gave no name as your agent", () => {
  expect(agentActivityAgent({ clientName: null, tokenName: null }, "Sam")).toBe("Your agent");
});

import { expect, it } from "vitest";

import { agentAbilities, agentChanges } from "./agentAbilities";

const leave = {
  id: "timeOff",
  agent: {
    prompts: [],
    abilities: ["check your leave", "ask for days off"],
    change: "ask for leave",
    writePromise: "It asks for leave for you.",
    toolLabels: {},
  },
};

it("lists what the agent does with each running module before tasks and approvals", () => {
  expect(agentAbilities([leave])).toBe(
    "check your leave, ask for days off, see your tasks and approve with a click",
  );
});

it("lists only tasks and approvals without modules", () => {
  expect(agentAbilities([])).toBe("see your tasks and approve with a click");
});

it("lists what an agent that may change things changes with each running module", () => {
  expect(agentChanges([leave])).toBe("read, ask for leave and show approvals");
  expect(agentChanges([])).toBe("read and show approvals");
});

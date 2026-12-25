import { expect, it } from "vitest";

import { agentAbilities, agentChanges } from "./agentAbilities";

const leave = {
  prompts: [],
  abilities: ["check your leave", "ask for days off"],
  change: "ask for leave",
  writePromise: "It asks for leave for you.",
  toolLabels: {},
};

it("lists what the agent does with each running module before tasks and approvals, and says there is more", () => {
  expect(agentAbilities([leave])).toBe(
    "check your leave, ask for days off, see your tasks, approve requests and more",
  );
});

it("lists only tasks and approvals without modules", () => {
  expect(agentAbilities([])).toBe("see your tasks, approve requests and more");
});

it("says an agent that may change things can change whatever its person can", () => {
  expect(agentChanges([leave])).toBe("read, ask for leave and change anything you can");
  expect(agentChanges([])).toBe("read and change anything you can");
});

import { expect, it } from "vitest";

import { agentChanges } from "./agentChanges";

const leave = {
  change: "ask for leave",
  writePromise: "It asks for leave for you.",
  toolLabels: {},
};

it("says an agent that may change things can change whatever its person can", () => {
  expect(agentChanges([leave])).toBe("read, ask for leave and change anything you can");
  expect(agentChanges([])).toBe("read and change anything you can");
});

import { expect, it } from "vitest";

import { extensionPoint } from "./extensionPoint";

it("keeps every module's part, run or not, for what modules wrote", () => {
  const labels = extensionPoint<string>("tool labels");
  labels.add("timeOff", "Asked for leave");

  expect(labels.allParts()).toEqual(["Asked for leave"]);
});

it("refuses a module's second part", () => {
  const cards = extensionPoint<string>("Today cards");
  cards.add("timeOff", "Who's out");

  expect(() => cards.add("timeOff", "Your time off")).toThrow(
    "The module timeOff is added to Today cards twice",
  );
});

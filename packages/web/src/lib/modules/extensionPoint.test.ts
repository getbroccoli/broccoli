import { expect, it } from "vitest";

import { extensionPoint } from "./extensionPoint";

it("keeps every module's part, run or not, for what modules wrote", () => {
  const labels = extensionPoint<string>("tool labels");
  labels.add("leave", "Asked for leave");

  expect(labels.allParts()).toEqual(["Asked for leave"]);
});

it("names the module that added a part in words", () => {
  const cards = extensionPoint<string>("Today cards");
  cards.add("timeOff", "Who's out");
  cards.add("acme.fleetVans", "Vans in use");

  expect(cards.moduleNameOf("Who's out")).toBe("Time off");
  expect(cards.moduleNameOf("Vans in use")).toBe("Fleet vans");
});

it("refuses a module's second part", () => {
  const cards = extensionPoint<string>("Today cards");
  cards.add("leave", "Who's out");

  expect(() => cards.add("leave", "Your time off")).toThrow(
    "The module leave is added to Today cards twice",
  );
});

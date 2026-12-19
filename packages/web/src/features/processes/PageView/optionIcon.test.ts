import { expect, it } from "vitest";

import { hasPhosphorIcon, iconToDraw, loadPhosphorIcon } from "./optionIcon";

it("knows a Phosphor component name and refuses one that is not", () => {
  expect(hasPhosphorIcon("Check")).toBe(true);
  expect(hasPhosphorIcon("Laptop")).toBe(true);
  expect(hasPhosphorIcon("laptop")).toBe(false);
  expect(hasPhosphorIcon(null)).toBe(false);
});

it("draws the loaded icon for this name, not the one held for another", async () => {
  const clock = () => null;
  expect(iconToDraw("Check", { name: "Clock", icon: clock })).toBeNull();

  const check = await loadPhosphorIcon("Check");
  if (!check) throw new Error("Check did not load");

  expect(iconToDraw("Check", { name: "Clock", icon: clock })).toBe(check);
  expect(iconToDraw("laptop", { name: "Check", icon: check })).toBeNull();
});

it("loads the Check icon", async () => {
  const icon = await loadPhosphorIcon("Check");

  expect(icon).toEqual(expect.any(Object));
  expect(await loadPhosphorIcon("laptop")).toBeNull();
});

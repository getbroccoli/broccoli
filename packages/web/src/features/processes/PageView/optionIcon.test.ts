import { expect, it } from "vitest";

import { hasPhosphorIcon, loadPhosphorIcon } from "./optionIcon";

it("knows a Phosphor component name and refuses one that is not", () => {
  expect(hasPhosphorIcon("Check")).toBe(true);
  expect(hasPhosphorIcon("Laptop")).toBe(true);
  expect(hasPhosphorIcon("laptop")).toBe(false);
  expect(hasPhosphorIcon(null)).toBe(false);
});

it("loads the Check icon", async () => {
  const icon = await loadPhosphorIcon("Check");

  expect(icon).toEqual(expect.any(Object));
  expect(await loadPhosphorIcon("laptop")).toBeNull();
});

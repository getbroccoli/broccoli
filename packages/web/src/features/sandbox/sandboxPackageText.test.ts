import { expect, it } from "vitest";

import { bannerBuild, packageNotice } from "./sandboxPackageText";

const packages = [
  { id: "acme.expenses", version: "0.1.1" },
  { id: "acme.fleet", version: "2.0.0" },
];

it("says which package under review a module page comes from", () => {
  expect(packageNotice("acme.expenses", packages)).toBe(
    "This page comes from the acme.expenses 0.1.1 package under review.",
  );
});

it("shows no package notice on a page of a module that is not packaged", () => {
  expect(packageNotice("acme.other", packages)).toBeNull();
});

it("names each package and version in the banner", () => {
  expect(bannerBuild("0.9.2", packages)).toBe(
    "acme.expenses, version 0.1.1 · acme.fleet, version 2.0.0",
  );
});

it("names the Broccoli release in the banner when no package is loaded", () => {
  expect(bannerBuild("0.9.2", [])).toBe("Broccoli 0.9.2");
});

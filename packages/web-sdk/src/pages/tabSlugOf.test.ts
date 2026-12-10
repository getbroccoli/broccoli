import { expect, it } from "vitest";

import { tabSlugOf } from "./index";

it("lowercases words and joins them with a dash", () => {
  expect(tabSlugOf("Open issues")).toBe("open-issues");
});

it("keeps accented letters and drops leading and trailing separators", () => {
  expect(tabSlugOf(" Über  uns! ")).toBe("über-uns");
});

it("returns an empty slug for a label with no letters or digits", () => {
  expect(tabSlugOf("★")).toBe("");
});

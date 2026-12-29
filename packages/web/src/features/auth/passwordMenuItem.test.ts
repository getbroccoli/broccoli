import { expect, it } from "vitest";

import { passwordMenuItem } from "./passwordMenuItem";

const base = {
  mode: "SELF_HOSTED",
  setupStep: "DONE",
  actingAs: false,
  demoExpiresAt: null,
  hasPassword: true,
} as const;

it("offers to change the password when the owner has one", () => {
  expect(passwordMenuItem(base)).toBe("change");
});

it("offers to set a password when the owner has none", () => {
  expect(passwordMenuItem({ ...base, hasPassword: false })).toBe("set");
});

it("hides the password item in a sandbox", () => {
  expect(passwordMenuItem({ ...base, mode: "SANDBOX" })).toBeNull();
});

it.each(["COMPANY", "IMPORT", "OWNER", "READY"] as const)(
  "hides the password item before setup is done at step %s",
  (setupStep) => {
    expect(passwordMenuItem({ ...base, setupStep })).toBeNull();
  },
);

it("hides the password item while acting as someone else", () => {
  expect(passwordMenuItem({ ...base, actingAs: true })).toBeNull();
});

it("hides the password item during the self-hosted demo", () => {
  expect(passwordMenuItem({ ...base, demoExpiresAt: "2099-01-01T00:00:00Z" })).toBeNull();
});

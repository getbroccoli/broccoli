import { expect, test } from "vitest";

import { ownClaimNote } from "./ownClaimText";

test("the note names the colleagues who can pay", () => {
  expect(ownClaimNote(["Priya Shah"])).toBe("Your own claim. Priya Shah can mark it paid.");
  expect(ownClaimNote(["Priya Shah", "Tom Reed"])).toBe(
    "Your own claim. Priya Shah or Tom Reed can mark it paid.",
  );
});

test("a long list of colleagues is cut short", () => {
  expect(ownClaimNote(["Ann Lee", "Ben Fox", "Cat Ray", "Dan Poe", "Eve Orr"])).toBe(
    "Your own claim. Ann Lee, Ben Fox, Cat Ray or 2 more can mark it paid.",
  );
});

test("the note stays useful when no colleague can be named", () => {
  expect(ownClaimNote([])).toBe("Your own claim. A colleague who pays claims has to mark it paid.");
});

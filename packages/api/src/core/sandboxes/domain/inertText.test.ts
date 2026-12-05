import { expect, it } from "vitest";

import { inertText } from "./inertText";

it("removes control characters and preserves tabs, newlines and literal markup", () => {
  expect(inertText("\u001b[31m<b>bold</b>\u0000\u0085\ttrip\n")).toBe("[31m<b>bold</b>\ttrip\n");
});

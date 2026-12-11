import { describe, expect, it } from "vitest";

import { noteLines } from "./noteLines";

describe("noteLines", () => {
  it("drops leading list markers and blank lines", () => {
    const lines = noteLines("- Adds X\n\n* Adds Y\n• Adds Z");

    expect(lines).toEqual(["Adds X", "Adds Y", "Adds Z"]);
  });

  it("keeps a minus sign that starts the text", () => {
    const lines = noteLines("-5% variance is now flagged");

    expect(lines).toEqual(["-5% variance is now flagged"]);
  });
});

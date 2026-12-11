import { describe, expect, it } from "vitest";

import { noteBlocks } from "./noteSections";

describe("noteBlocks", () => {
  it("reads a note in the release template as a text paragraph, labels and checks", () => {
    const note = `Tracks IT and office requests as numbered issues, grouped into projects.

## Key pages
- Issues: list with filters › issue (details, history)
- Settings › Issues: number prefix

## Tables
- Issue: number, title, status, priority, assignee, due date, files
`;

    const blocks = noteBlocks(note);

    expect(blocks).toEqual([
      {
        kind: "text",
        text: "Tracks IT and office requests as numbered issues, grouped into projects.",
      },
      { kind: "label", text: "Key pages" },
      { kind: "check", text: "Issues: list with filters › issue (details, history)" },
      { kind: "check", text: "Settings › Issues: number prefix" },
      { kind: "label", text: "Tables" },
      { kind: "check", text: "Issue: number, title, status, priority, assignee, due date, files" },
    ]);
  });

  it("reads star and bullet list marks as checks without the mark", () => {
    const blocks = noteBlocks("* Adds holiday calendars\n• Adds a team view");

    expect(blocks).toEqual([
      { kind: "check", text: "Adds holiday calendars" },
      { kind: "check", text: "Adds a team view" },
    ]);
  });

  it("reads a line starting with a minus sign but no space as plain text", () => {
    const blocks = noteBlocks("-5% variance is now flagged");

    expect(blocks).toEqual([{ kind: "text", text: "-5% variance is now flagged" }]);
  });

  it("reads a plain line of an older note without marks as plain text", () => {
    const blocks = noteBlocks("Adds holiday calendars");

    expect(blocks).toEqual([{ kind: "text", text: "Adds holiday calendars" }]);
  });
});

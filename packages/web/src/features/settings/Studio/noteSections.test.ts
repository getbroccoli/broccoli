import { describe, expect, it } from "vitest";

import { noteSections, summaryLineOf } from "./noteSections";

const templateNote = `Tracks IT and office requests as numbered issues, grouped into projects.

## Key pages
- Issues: list with filters › issue (details, history)
- Projects: list › project with its issues

## Tables
- Issue: number, title, status
`;

describe("noteSections", () => {
  it("reads a note in the release template as a summary and labelled lists", () => {
    const sections = noteSections(templateNote);

    expect(sections).toEqual([
      {
        kind: "text",
        text: "Tracks IT and office requests as numbered issues, grouped into projects.",
      },
      {
        kind: "list",
        label: "Key pages",
        items: [
          "Issues: list with filters › issue (details, history)",
          "Projects: list › project with its issues",
        ],
      },
      { kind: "list", label: "Tables", items: ["Issue: number, title, status"] },
    ]);
  });

  it("reads an older note of plain lines as one unlabelled list", () => {
    const sections = noteSections("Adds holiday calendars\nAdds a team view");

    expect(sections).toEqual([
      { kind: "list", label: null, items: ["Adds holiday calendars", "Adds a team view"] },
    ]);
  });

  it("joins a summary wrapped over two lines into one paragraph", () => {
    const note = "Tracks IT and office requests\nas numbered issues.\n\n## Tables\n- Issue";

    const sections = noteSections(note);

    expect(sections[0]).toEqual({
      kind: "text",
      text: "Tracks IT and office requests as numbered issues.",
    });
  });

  it("reads items before any label as an unlabelled list", () => {
    const sections = noteSections("* Adds holiday calendars\n• Adds a team view");

    expect(sections).toEqual([
      { kind: "list", label: null, items: ["Adds holiday calendars", "Adds a team view"] },
    ]);
  });

  it("keeps a label without items as an empty list before the text after it", () => {
    const sections = noteSections("## Tables\nNo new tables.");

    expect(sections).toEqual([
      { kind: "list", label: "Tables", items: [] },
      { kind: "text", text: "No new tables." },
    ]);
  });

  it("ends a paragraph at a blank line", () => {
    const note = "Tracks requests.\n\nSends a reminder each Monday.\n\n## Tables\n- Request";

    const sections = noteSections(note);

    expect(sections).toEqual([
      { kind: "text", text: "Tracks requests." },
      { kind: "text", text: "Sends a reminder each Monday." },
      { kind: "list", label: "Tables", items: ["Request"] },
    ]);
  });

  it("joins a line right after an item onto that item", () => {
    const note = "## Tables\n- Issue: number,\n  title, status\n- Project: name";

    const sections = noteSections(note);

    expect(sections).toEqual([
      { kind: "list", label: "Tables", items: ["Issue: number, title, status", "Project: name"] },
    ]);
  });

  it("reads a line starting with a minus sign as text, not an item", () => {
    const sections = noteSections("## Key pages\n- Expenses\n\n-5% fee on late claims");

    expect(sections).toEqual([
      { kind: "list", label: "Key pages", items: ["Expenses"] },
      { kind: "text", text: "-5% fee on late claims" },
    ]);
  });

  it("reads Windows line endings like plain newlines", () => {
    const sections = noteSections(templateNote.replaceAll("\n", "\r\n"));

    expect(sections).toEqual(noteSections(templateNote));
  });
});

describe("summaryLineOf", () => {
  it("returns the first text line of a release note", () => {
    const note = "Numbered issues.\nAssign emails.\n\n## Key pages\n- Issues";

    const summary = summaryLineOf(note);

    expect(summary).toBe("Numbered issues.");
  });

  it("returns null for a note with only list items", () => {
    const note = "## Key pages\n- Issues\n- Projects";

    const summary = summaryLineOf(note);

    expect(summary).toBeNull();
  });
});

import { describe, expect, it } from "vitest";

import { noteSections } from "./noteSections";

describe("noteSections", () => {
  it("reads a note in the release template as a summary and labelled lists", () => {
    const note = `Tracks IT and office requests as numbered issues, grouped into projects.

## Key pages
- Issues: list with filters › issue (details, history)
- Projects: list › project with its issues

## Tables
- Issue: number, title, status
`;

    const sections = noteSections(note);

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
});

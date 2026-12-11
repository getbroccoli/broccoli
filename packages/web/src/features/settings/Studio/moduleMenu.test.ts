import { describe, expect, it } from "vitest";

import { moduleMenuEntryOf } from "./moduleMenu";

describe("moduleMenuEntryOf", () => {
  it("finds the page's menu entry for the module", () => {
    const menu = {
      pages: [
        { moduleId: "acme.bikes", label: "Bikes", path: "/bikes" },
        { moduleId: "acme.issues", label: "Issues", path: "/issues" },
      ],
      processes: [],
    };

    const entry = moduleMenuEntryOf(menu, "acme.bikes");

    expect(entry).toEqual({ kind: "page", label: "Bikes", path: "/bikes" });
  });

  it("finds the first process's menu entry when the module adds no page", () => {
    const menu = {
      pages: [],
      processes: [
        { moduleId: "acme.bikes", key: "report", menu: null },
        { moduleId: "acme.bikes", key: "request", menu: { label: "Request a bike" } },
      ],
    };

    const entry = moduleMenuEntryOf(menu, "acme.bikes");

    expect(entry).toEqual({
      kind: "process",
      label: "Request a bike",
      moduleId: "acme.bikes",
      key: "request",
    });
  });

  it("has no entry for a module the menu does not show", () => {
    const menu = { pages: [], processes: [] };

    const entry = moduleMenuEntryOf(menu, "acme.bikes");

    expect(entry).toBeNull();
  });
});

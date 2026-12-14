import { expect, it } from "vitest";

import { employeePanelSearch, listSearchOf, shownTab } from "./employeePanelSearch";

it("opens Overview with all changes for an empty search", () => {
  const search = employeePanelSearch.parse({});

  expect(search).toEqual({ tab: "overview", changes: "all" });
});

it("keeps History filtered to Employment terms", () => {
  const search = employeePanelSearch.parse({ tab: "history", changes: "employmentTerms" });

  expect(search).toEqual({ tab: "history", changes: "employmentTerms" });
});

it("keeps a module's tab for the panel to show or fall back on", () => {
  const search = employeePanelSearch.parse({ tab: "overtime" });

  expect(search.tab).toBe("overtime");
});

it("opens Overview for a tab that is not text", () => {
  const search = employeePanelSearch.parse({ tab: 123 });

  expect(search.tab).toBe("overview");
});

it("falls back to all changes for an unknown filter", () => {
  const search = employeePanelSearch.parse({ changes: "unknown" });

  expect(search.changes).toBe("all");
});

it.each([
  { asked: "overtime", shownTabs: ["overview", "overtime", "history"], shown: "overtime" },
  { asked: "overtime", shownTabs: ["overview", "history"], shown: "overview" },
  { asked: "unknown", shownTabs: ["overview", "history"], shown: "overview" },
] as const)("shows $shown for $asked among $shownTabs", ({ asked, shownTabs, shown }) => {
  expect(shownTab(asked, shownTabs)).toBe(shown);
});

it("keeps the list's grouping and folded groups when the panel closes", () => {
  const search = listSearchOf({ q: "ann", group: "department", folded: ["sales"] });

  expect(search).toMatchObject({ q: "ann", group: "department", folded: ["sales"] });
});

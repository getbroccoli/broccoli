import { expect, it } from "vitest";

import { fleet } from "#test/support";

import { checkAppPages } from "./checkAppPages";

const page = (path: string, tabs: Record<string, object>) => ({
  path,
  frame: "app" as const,
  catalog: "^0.1.88",
  spec: {
    root: "tabs",
    elements: {
      tabs: { type: "Tabs", props: {}, children: Object.keys(tabs) },
      ...Object.fromEntries(
        Object.entries(tabs).map(([key, props]) => [key, { type: "Tab", props, children: [] }]),
      ),
    },
  },
});

const allJobs = page("/all-jobs", { all: { label: "All" }, drafts: { label: "Drafts" } });

const check = (link: object, target = allJobs) =>
  checkAppPages([
    {
      ...fleet({ processes: [], pages: [] }),
      appPages: [page("/jobs", { mine: { label: "Mine" }, link }), target],
    },
  ]);

it("accepts a tab that opens the tab of the same label on another page", () => {
  expect(check({ label: "All", page: "/all-jobs" })).toHaveLength(2);
});

it.each([
  [
    "a page the module lacks",
    { label: "All", page: "/nowhere" },
    "opens page /nowhere, which its module does not declare",
  ],
  [
    "a page without that tab",
    { label: "Everything", page: "/all-jobs" },
    'opens page /all-jobs, which has no tab "Everything" of its own',
  ],
  [
    "a profile the module lacks",
    { label: "All", page: "/all-jobs", requiresProfile: "HR" },
    "has a requiresProfile that names no profile its module declares",
  ],
])("refuses a tab that names %s", (_case, link, reason) => {
  expect(() => check(link)).toThrow(`page /jobs element link ${reason}`);
});

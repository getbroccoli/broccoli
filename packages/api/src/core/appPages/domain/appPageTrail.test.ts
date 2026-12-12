import type { AppPageDeclaration } from "@getbroccoli/sdk/module";
import { expect, it } from "vitest";

import { fleet } from "#test/support";

import { trailOf } from "./appPageTrail";
import { type AppPageModule, checkAppPages } from "./checkAppPages";

it("lists ancestors shortest first with their page titles and addresses", () => {
  const pages = checkAppPages([
    issuesPages(
      appPage("/issues/reports/monthly", "Monthly report"),
      appPage("/issues/reports", "Reports"),
      appPage("/issues", "Issues"),
    ),
  ]);

  const trail = trailOf(pages, pages[0]!, {}, {});

  expect(trail).toEqual([
    { title: "Issues", address: "/issues" },
    { title: "Reports", address: "/issues/reports" },
  ]);
});

it("requires a strict prefix of whole path segments", () => {
  const pages = checkAppPages([
    issuesPages(
      appPage("/issues/reports", "Reports"),
      appPage("/issues/report", "Report"),
      appPage("/issues/reports/monthly", "Monthly report"),
      appPage("/issues", "Issues"),
    ),
  ]);

  const trail = trailOf(pages, pages[0]!, {}, {});

  expect(trail).toEqual([{ title: "Issues", address: "/issues" }]);
});

it("uses a record param's title and fills its address in the trail", () => {
  const project = { recordType: "acme.fleet.Job" };
  const issue = { recordType: "acme.fleet.Job", field: "reference" };
  const pages = checkAppPages([
    {
      ...fleet(),
      appPages: [
        { ...appPage("/projects/:project/issues/:issue", "Issue"), params: { project, issue } },
        { ...appPage("/projects/:project", "Project"), params: { project } },
        appPage("/projects", "Projects"),
      ],
    },
  ]);

  const trail = trailOf(
    pages,
    pages[0]!,
    { project: "p1", issue: "ISSUE-4" },
    { project: "Office move", issue: "Fix printer" },
  );

  expect(trail).toEqual([
    { title: "Projects", address: "/projects" },
    { title: "Office move", address: "/projects/p1" },
  ]);
});

it("omits an untitled param ancestor and keeps the other ancestors", () => {
  const project = {
    ...appPage("/projects/:project", "Project"),
    spec: { root: "content", elements: { content: { type: "Section", props: {} } } },
  };
  const pages = checkAppPages([
    issuesPages(
      appPage("/projects/:project/issues/:issue", "Issue"),
      appPage("/projects/:project/issues", "Issues"),
      project,
      appPage("/projects", "Projects"),
    ),
  ]);

  const trail = trailOf(pages, pages[0]!, { project: "p1", issue: "ISSUE-4" }, {});

  expect(trail).toEqual([
    { title: "Projects", address: "/projects" },
    { title: "Issues", address: "/projects/p1/issues" },
  ]);
});

it("skips an ancestor with a different param name at the same path segment", () => {
  const pages = checkAppPages([
    issuesPages(
      appPage("/projects/:project/issues/:other", "Issue"),
      appPage("/projects/:other", "Other project"),
      appPage("/projects", "Projects"),
    ),
  ]);

  const trail = trailOf(pages, pages[0]!, { project: "p1", other: "ISSUE-4" }, {});

  expect(trail).toEqual([{ title: "Projects", address: "/projects" }]);
});

it("skips an ancestor that finds the same param's record another way", () => {
  const byReference = { recordType: "acme.fleet.Job", field: "reference" };
  const pages = checkAppPages([
    {
      ...fleet(),
      appPages: [
        { ...appPage("/projects/:project/issues", "Issues"), params: { project: byReference } },
        {
          ...appPage("/projects/:project", "Project"),
          params: { project: { recordType: "acme.fleet.Job" } },
        },
        appPage("/projects", "Projects"),
      ],
    },
  ]);

  const trail = trailOf(pages, pages[0]!, { project: "P-1" }, { project: "Office move" });

  expect(trail).toEqual([{ title: "Projects", address: "/projects" }]);
});

it("skips a record crumb whose address opens another page", () => {
  const project = { recordType: "acme.fleet.Job" };
  const pages = checkAppPages([
    {
      ...fleet(),
      appPages: [
        { ...appPage("/projects/:project/issues", "Issues"), params: { project } },
        { ...appPage("/projects/:project", "Project"), params: { project } },
        appPage("/projects/new", "New project"),
        appPage("/projects", "Projects"),
      ],
    },
  ]);

  const trail = trailOf(pages, pages[0]!, { project: "new" }, { project: "Office move" });

  expect(trail).toEqual([{ title: "Projects", address: "/projects" }]);
});

it("skips ancestors declared by another module", () => {
  const pages = checkAppPages([
    issuesPages(appPage("/issues/reports", "Reports")),
    { id: "acme.support", dependsOn: [], appPages: [appPage("/issues", "Issues")] },
  ]);

  const trail = trailOf(pages, pages[0]!, {}, {});

  expect(trail).toEqual([]);
});

it("skips an ancestor whose root is a Section", () => {
  const section = {
    ...appPage("/issues", "Issues"),
    spec: {
      root: "content",
      elements: {
        content: { type: "Section", props: { title: "Issues" }, children: ["details"] },
        details: { type: "Page", props: { title: "Issue details" } },
      },
    },
  };
  const pages = checkAppPages([issuesPages(appPage("/issues/reports", "Reports"), section)]);

  const trail = trailOf(pages, pages[0]!, {}, {});

  expect(trail).toEqual([]);
});

it("skips an ancestor whose Page root has no title", () => {
  const pages = checkAppPages([
    issuesPages(appPage("/issues/reports", "Reports"), appPage("/issues", "Issues")),
  ]);
  const parent = pages[1]!;
  // The catalog requires a Page title at startup.
  Reflect.deleteProperty(parent.spec.elements[parent.spec.root]!.props, "title");

  const trail = trailOf(pages, pages[0]!, {}, {});

  expect(trail).toEqual([]);
});

it("returns an empty trail for a top-level page", () => {
  const pages = checkAppPages([issuesPages(appPage("/issues", "Issues"))]);

  const trail = trailOf(pages, pages[0]!, {}, {});

  expect(trail).toEqual([]);
});

it("includes the issues list in the trail of an issue page with a param", () => {
  const pages = checkAppPages([
    issuesPages(appPage("/issues/:key", "Issue"), appPage("/issues", "Issues")),
  ]);

  const trail = trailOf(pages, pages[0]!, { key: "ISSUE-4" }, {});

  expect(trail).toEqual([{ title: "Issues", address: "/issues" }]);
});

function issuesPages(...appPages: AppPageDeclaration[]): AppPageModule {
  return { id: "acme.issues", dependsOn: [], appPages };
}

function appPage(path: string, title: string): AppPageDeclaration {
  return {
    path,
    frame: "app",
    catalog: "^0.1.5",
    spec: { root: "content", elements: { content: { type: "Page", props: { title } } } },
  };
}

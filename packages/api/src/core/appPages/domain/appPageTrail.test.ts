import type { AppPageDeclaration } from "@getbroccoli/sdk/module";
import { expect, it } from "vitest";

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

  const trail = trailOf(pages, pages[0]!);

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

  const trail = trailOf(pages, pages[0]!);

  expect(trail).toEqual([{ title: "Issues", address: "/issues" }]);
});

it("skips ancestors with path params", () => {
  const pages = checkAppPages([
    issuesPages(
      appPage("/issues/:key/activity", "Activity"),
      appPage("/issues/:key", "Issue"),
      appPage("/issues", "Issues"),
    ),
  ]);

  const trail = trailOf(pages, pages[0]!);

  expect(trail).toEqual([{ title: "Issues", address: "/issues" }]);
});

it("skips ancestors declared by another module", () => {
  const pages = checkAppPages([
    issuesPages(appPage("/issues/reports", "Reports")),
    { id: "acme.support", dependsOn: [], appPages: [appPage("/issues", "Issues")] },
  ]);

  const trail = trailOf(pages, pages[0]!);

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

  const trail = trailOf(pages, pages[0]!);

  expect(trail).toEqual([]);
});

it("skips an ancestor whose Page root has no title", () => {
  const pages = checkAppPages([
    issuesPages(appPage("/issues/reports", "Reports"), appPage("/issues", "Issues")),
  ]);
  const parent = pages[1]!;
  // The catalog requires a Page title at startup.
  Reflect.deleteProperty(parent.spec.elements[parent.spec.root]!.props, "title");

  const trail = trailOf(pages, pages[0]!);

  expect(trail).toEqual([]);
});

it("returns an empty trail for a top-level page", () => {
  const pages = checkAppPages([issuesPages(appPage("/issues", "Issues"))]);

  const trail = trailOf(pages, pages[0]!);

  expect(trail).toEqual([]);
});

it("includes the issues list in the trail of an issue page with a param", () => {
  const pages = checkAppPages([
    issuesPages(appPage("/issues/:key", "Issue"), appPage("/issues", "Issues")),
  ]);

  const trail = trailOf(pages, pages[0]!);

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

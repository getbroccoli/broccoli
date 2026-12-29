import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterContextProvider,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { NavLink } from "./NavLink";

it("marks only the selected entry as current when two links open the same page", async () => {
  const [main, management] = await renderLinksAt(
    "/documents",
    <>
      <NavLink item={{ to: "/documents", label: "Main documents" }} active />
      <NavLink item={{ to: "/documents", label: "Managed documents" }} active={false} />
    </>,
  );

  expect(main).toContain('href="/documents"');
  expect(management).toContain('href="/documents"');
  expect(main).toContain("text-background");
  expect(management).not.toContain("text-background");
  expect(main).toContain('aria-current="page"');
  expect(management).not.toContain('aria-current="page"');
});

it("follows the router for Settings links without a selected entry", async () => {
  const [locations, departments] = await renderLinksAt(
    "/settings/locations/office",
    <>
      <NavLink item={{ to: "/settings/locations", label: "Locations" }} />
      <NavLink item={{ to: "/settings/departments", label: "Departments" }} />
    </>,
  );

  expect(locations).toContain("text-background");
  expect(departments).not.toContain("text-background");
  expect(locations).toContain('aria-current="page"');
  expect(departments).not.toContain('aria-current="page"');
});

async function renderLinksAt(path: string, links: ReactNode) {
  const rootRoute = createRootRoute();
  const router = createRouter({
    routeTree: rootRoute.addChildren([createRoute({ getParentRoute: () => rootRoute, path })]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  await router.load();

  const markup = renderToStaticMarkup(
    <RouterContextProvider router={router}>{links}</RouterContextProvider>,
  );
  return markup.match(/<a [^>]+>/g) ?? [];
}

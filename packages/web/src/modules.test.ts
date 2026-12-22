import { defineWebModule, type WebModuleDefinition } from "@getbroccoli/web-sdk/module";
import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { expect, it } from "vitest";

import { isWebModuleLeftOut } from "@/lib/modules";
import { appMenuItems } from "@/shell";

import { composeWebModules } from "./modules";

it.each([
  ["built for another web SDK", "acme.range"],
  ["with a core person tab's id", "acme.tab"],
  ["with a page in an unknown frame", "acme.frame"],
  ["with a page at a core page's address", "acme.core"],
  ["with a page at an earlier module's address", "acme.taken"],
  ["with a page at a core page's address in another frame", "acme.login"],
  ["with a page at a core page's address under another parameter name", "acme.param"],
])("leaves out a packaged module %s", (_, id) => {
  expect(appMenuItems.partsOf(new Set([id]))).toEqual([]);
  expect(isWebModuleLeftOut(id)).toBe(true);
});

it("adds the packaged modules around the ones it leaves out", () => {
  expect(appMenuItems.partsOf(new Set([first.id, last.id]))).toEqual([
    first.parts.appMenu,
    last.parts.appMenu,
  ]);
  expect(router.routesById).toHaveProperty(["/_authenticated/acme.first"]);
  expect(router.routesById).toHaveProperty(["/_authenticated/acme.last"]);
  expect(isWebModuleLeftOut(last.id)).toBe(false);
});

// Extension points and pages take modules once per page load, so the tests share one composition.
const first = menuModule("acme.first");
const last = menuModule("acme.last");
const { routeTree } = composeWebModules([
  first,
  faultyModule("acme.range", { webSdkRange: "^9.0.0" }),
  faultyModule("acme.tab", { personTabs: [{ id: "documents" }] }),
  faultyModule("acme.frame", { pages: [{ frame: "side", path: "/side" }] }),
  faultyModule("acme.core", { pages: [{ frame: "app", path: "/people" }] }),
  faultyModule("acme.taken", { pages: [{ frame: "app", path: "/acme.first" }] }),
  faultyModule("acme.login", { pages: [{ frame: "app", path: "/login" }] }),
  faultyModule("acme.param", { pages: [{ frame: "app", path: "/People/$person" }] }),
  last,
]);
const router = createRouter({
  routeTree,
  history: createMemoryHistory(),
  context: { apolloClient: undefined! },
});

function menuModule(id: string) {
  return defineWebModule({
    id,
    webSdkRange: "^0.1.0",
    parts: { appMenu: [{ to: "/time-off", label: id }] },
    pages: [{ frame: "app", path: `/${id}`, component: () => null }],
  });
}

/** A working module with one fault its types would refuse, as a packaged module is plain JavaScript. */
function faultyModule(id: string, { personTabs, ...fault }: Record<string, unknown>) {
  const working = menuModule(id);
  return {
    ...working,
    parts: { ...working.parts, personTabs },
    ...fault,
  } as unknown as WebModuleDefinition;
}

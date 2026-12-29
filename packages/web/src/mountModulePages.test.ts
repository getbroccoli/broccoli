import { ApolloClient, ApolloLink, InMemoryCache } from "@apollo/client";
import { defineWebModule } from "@getbroccoli/web-sdk/module";
import { stripSearchParams } from "@getbroccoli/web-sdk/router";
import {
  DEFAULT_SETUP_INVITE_SEARCH,
  type ModuleSetupPage,
  parseSetupInviteSearch,
  type SetupInviteSearch,
} from "@getbroccoli/web-sdk/setup";
import { createMemoryHistory, createRouter, isNotFound } from "@tanstack/react-router";
import { of } from "rxjs";
import { afterEach, expect, it, vi } from "vitest";

import type { SessionQuery } from "@/__generated__/graphql";

import { addWebModules } from "./addWebModules";
import { mountModulePages } from "./mountModulePages";

it("opens a module page in the authenticated layout", async () => {
  const { matches } = await openPage("/reports?year=2027");

  expect(matches.map(({ routeId }) => routeId)).toEqual([
    "__root__",
    "/_authenticated",
    "/_authenticated/reports",
  ]);
  expect(matches.at(-1)?.status).toBe("success");
});

it("uses the module page's default year for malformed search", async () => {
  const { redirect } = await openPage("/reports?year=invalid");

  expect(redirect).toBe("/reports?year=2026");
});

it.each(["/reports?year=2027", "/settings/reports/weekly", "/setup/reports"])(
  "answers not found at %s when its module is off",
  async (path) => {
    const { matches } = await openPage(path, { enabledModules: [] });

    expect(matches.some(({ error }) => isNotFound(error))).toBe(true);
  },
);

it.each(["/settings/reports", "/setup/reports"])(
  "sends a signed-out visitor at %s to sign in with their destination",
  async (path) => {
    const { redirect } = await openPage(path, { me: null });

    expect(redirect).toBe(`/login?redirect=${encodeURIComponent(path)}`);
  },
);

it("opens a report by id under its settings page", async () => {
  const { matches } = await openPage("/settings/reports/weekly");

  expect(matches.map(({ routeId }) => routeId)).toEqual([
    "__root__",
    "/_authenticated",
    "/_authenticated/settings",
    "/_authenticated/settings/reports",
    "/_authenticated/settings/reports/$reportId",
  ]);
  expect(matches.at(-1)).toMatchObject({ status: "success", params: { reportId: "weekly" } });
});

it("sends a member without workspace management to their own settings", async () => {
  const { redirect } = await openPage("/settings/reports", {
    me: { ...admin, operations: [], permissionProfiles: ["EMPLOYEE"] },
  });

  expect(redirect).toBe("/settings/tokens");
});

it("opens a module's setup page for the holder at its step", async () => {
  const { matches } = await openPage("/setup/reports", setupHolder);

  expect(matches.at(-1)).toMatchObject({ routeId: "/setup/reports", status: "success" });
});

it("sends the holder to the current step before the module's setup page opens", async () => {
  const { redirect } = await openPage("/setup/reports", {
    ...setupHolder,
    setup: { ...setupHolder.setup, step: "COMPANY" },
  });

  expect(redirect).toBe("/setup/company");
});

it("leaves the default setup invite audience out of the address", async () => {
  const { redirect } = await openPage("/setup/reports?audience=ONLY_ADMINS", setupHolder);

  expect(redirect).toBe("/setup/reports");
});

it("opens the core People route alongside module pages", async () => {
  const { matches } = await openPage("/people");

  expect(matches.at(-1)).toMatchObject({ routeId: "/_authenticated/people", status: "success" });
});

it("names the module and its unknown page frame when mounting fails", async () => {
  // The shared Reports route tree has already mounted; a new app mounts its pages once.
  vi.resetModules();
  const { mountModulePages } = await import("./mountModulePages");
  const travel = defineWebModule({
    id: "travel",
    webSdkRange: "^0.1.0",
    parts: {},
    pages: [
      {
        // @ts-expect-error A packaged JavaScript module can supply an unknown frame.
        frame: "setting",
        path: "/travel",
        component: () => null,
      },
    ],
  });

  expect(() => mountModulePages([travel])).toThrow(
    "The web module travel has a page in the unknown frame setting",
  );
});

it("refuses a module that declares a setup page without a setup step", () => {
  const travel = defineWebModule({
    id: "travel",
    webSdkRange: "^0.1.0",
    parts: {},
    pages: [{ frame: "setup", path: "/travel", component: () => null }],
  });

  expect(() => mountModulePages([travel])).toThrow(
    new Error("The web module travel has a setup page but no setup step with its id and path"),
  );
});

it.each([
  ["travelDefaults", "/setup/travel" as ModuleSetupPage["path"]],
  ["travel", "/setup/who"],
] as const)(
  "refuses setup step %s at %s for the travel module's /setup/travel page",
  (id, path) => {
    const travel = defineWebModule({
      id: "travel",
      webSdkRange: "^0.1.0",
      parts: {
        setup: {
          page: { id, title: "Travel", path },
          finishInput: () => ({}),
          forget: () => {},
        },
      },
      pages: [{ frame: "setup", path: "/travel", component: () => null }],
    });

    expect(() => mountModulePages([travel])).toThrow(
      new Error("The web module travel has a setup page but no setup step with its id and path"),
    );
  },
);

it("refuses to mount module pages a second time", () => {
  expect(() => mountModulePages([reports])).toThrow(new Error("Module pages are mounted once"));
});

it("marks an unknown app page not found", async () => {
  const { matches } = await openPage("/inventory", {}, missingPages);

  expect(matches.at(-1)).toMatchObject({ routeId: "/_authenticated/$", status: "notFound" });
});

it("marks an unknown manual process not found", async () => {
  const { matches } = await openPage("/apps/inventory/missing", {}, missingPages);

  expect(matches.at(-1)).toMatchObject({
    routeId: "/apps/$moduleId/$processKey/{-$recordId}",
    status: "notFound",
  });
});

it("marks an unknown task page not found", async () => {
  const { matches } = await openPage("/tasks/missing/page", {}, missingPages);

  expect(matches.at(-1)).toMatchObject({ routeId: "/tasks/$taskId/page", status: "notFound" });
});

it("marks an unknown public process not found", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 404 }));

  const { matches } = await openPage("/f/inventory/missing", {}, missingPages);

  expect(matches.at(-1)).toMatchObject({
    routeId: "/f/$moduleId/$processKey",
    status: "notFound",
  });
});

const reports = defineWebModule({
  id: "reports",
  webSdkRange: "^0.1.0",
  parts: {
    setup: {
      // The app's registered router has only production paths. This router also mounts Reports.
      page: {
        id: "reports",
        title: "Reports",
        path: "/setup/reports" as ModuleSetupPage["path"],
      },
      finishInput: () => ({}),
      forget: () => {},
    },
  },
  pages: [
    {
      frame: "app",
      path: "/reports",
      validateSearch: ({ year }: Record<string, unknown>) => ({
        year: typeof year === "number" && Number.isInteger(year) ? year : 2026,
      }),
      component: () => null,
    },
    {
      frame: "settings",
      path: "/reports",
      component: () => null,
      children: [{ path: "/$reportId", component: () => null }],
    },
    {
      frame: "setup",
      path: "/reports",
      validateSearch: parseSetupInviteSearch,
      search: { middlewares: [stripSearchParams<SetupInviteSearch>(DEFAULT_SETUP_INVITE_SEARCH)] },
      component: () => null,
    },
  ],
});

addWebModules([reports]);
const routeTree = mountModulePages([reports]);

const admin: NonNullable<SessionQuery["me"]> = {
  id: "admin",
  email: "admin@example.com",
  isOwner: false,
  hasPassword: true,
  permissionProfiles: ["ADMIN"],
  operations: ["MANAGE_WORKSPACE"],
  canAddPeople: false,
  employee: null,
  actingAs: null,
};
const setup: SessionQuery["setup"] = {
  id: "instance",
  step: "DONE",
  mode: "SELF_HOSTED",
  holder: "NOBODY",
  approvedPeopleCount: 0,
  demoExpiresAt: null,
  ownerSignInMethod: null,
  passwordResetByEmail: false,
  sandbox: null,
};
const setupHolder = {
  me: null,
  // Approved people keep this off the fresh path, whose list leaves module pages out.
  setup: { ...setup, step: "OWNER", holder: "YOU", approvedPeopleCount: 1 },
} satisfies Partial<SessionQuery>;

afterEach(() => vi.restoreAllMocks());

const missingPages = { appPage: null, manualProcesses: [], taskPage: null };

async function openPage(
  path: string,
  session: Partial<SessionQuery> = {},
  pages: Record<string, unknown> = {},
) {
  const data = { me: admin, setup, enabledModules: [{ id: "reports" }], ...pages, ...session };
  if (data.setup.holder === "YOU") {
    // The setup holder renews the cookie over HTTP when the session is first read.
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));
  }
  const apolloClient = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(() => of({ data })),
  });
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { apolloClient },
  });

  await router.load();

  const result = router._serverResult;
  return {
    matches: router.state.matches,
    redirect: result?.type === "redirect" ? result.redirect.headers.get("Location") : null,
  };
}

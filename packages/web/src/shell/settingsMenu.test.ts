import { expect, it } from "vitest";

import { openSettingsEntry, settingsMenuOf, settingsPathsOf } from "./settingsMenu";

const TIME_OFF = {
  to: "/settings/time-off",
  label: "Time off",
  operation: "timeOff.MANAGE_SETTINGS",
} as const;
const EXAMPLE = { id: "acme.example", label: "Example" };

it("groups an owner's settings, with the modules from A to Z before Manage modules and Studio", () => {
  expect(outlineOf(menuFor(OWNER, [TIME_OFF], [EXAMPLE]))).toEqual({
    company: {
      People: ["Employment terms", "Locations", "Departments"],
      "Fields & labels": ["Custom fields", "Labels"],
      Documents: ["Documents"],
      Processes: ["Processes"],
      Workspace: ["General", "AI", "Email", "Google Maps"],
      Permissions: ["Permissions"],
    },
    modules: {
      Example: ["Example"],
      "Time off": ["Time off"],
      "Manage modules": ["Manage modules"],
      Studio: ["Studio"],
    },
    personal: { "Personal tokens": ["Personal tokens"] },
  });
});

it("names an entry after its page when the person may open only that one", () => {
  const menu = menuFor({ operations: ["employees.MANAGE_TERMS", "MANAGE_LABELS"] });

  expect(outlineOf(menu)).toEqual({
    company: { "Employment terms": ["Employment terms"], Labels: ["Labels"] },
    modules: {},
    personal: { "Personal tokens": ["Personal tokens"] },
  });
});

it("shows a module's settings to holders of its operation only", () => {
  const holder = menuFor({ operations: ["timeOff.MANAGE_SETTINGS"] }, [TIME_OFF]);
  const other = menuFor({ operations: ["MANAGE_LABELS"] }, [TIME_OFF]);

  expect(settingsPathsOf(holder)).toEqual(["/settings/time-off", "/settings/tokens"]);
  expect(settingsPathsOf(other)).toEqual(["/settings/labels", "/settings/tokens"]);
});

it("lists the paths a person may open in menu order", () => {
  const me = {
    operations: ["MANAGE_PERMISSIONS", "timeOff.MANAGE_SETTINGS", "employees.MANAGE_TERMS"],
  };

  expect(settingsPathsOf(menuFor(me, [TIME_OFF], [EXAMPLE]))).toEqual([
    "/settings/terms",
    "/settings/permissions",
    "/settings/modules/acme.example",
    "/settings/time-off",
    "/settings/tokens",
  ]);
});

it("offers a person without operations their own tokens", () => {
  expect(settingsPathsOf(menuFor({ operations: [] }))).toEqual(["/settings/tokens"]);
});

it("drops Documents, Permissions and tokens while acting as someone else", () => {
  const me = {
    operations: ["documents.MANAGE_CATEGORIES", "MANAGE_PERMISSIONS"],
    actingAs: { id: "1" },
  };

  expect(settingsPathsOf(menuFor(me))).toEqual([]);
});

it("hides Manage modules and Studio in a sandbox", () => {
  const paths = settingsPathsOf(settingsMenuOf(OWNER, "SANDBOX", [], []));

  expect(paths).not.toContain("/settings/modules");
  expect(paths).not.toContain("/settings/studio");
});

it("hides the Google Maps key on a managed workspace", () => {
  expect(settingsPathsOf(settingsMenuOf(OWNER, "MANAGED", [], []))).not.toContain(
    "/settings/google-maps",
  );
});

it("opens an entry on each of its tabs and on the items under them", () => {
  const menu = menuFor(OWNER);

  expect(openSettingsEntry(menu, "/settings/locations/office")).toMatchObject({
    entry: { label: "People" },
    page: { label: "Locations" },
  });
});

it("opens a module's own entry rather than Manage modules", () => {
  const menu = menuFor(OWNER, [], [EXAMPLE]);

  expect(openSettingsEntry(menu, "/settings/modules/acme.example")?.entry.label).toBe("Example");
  expect(openSettingsEntry(menu, "/settings/modules")?.entry.label).toBe("Manage modules");
});

const OWNER = {
  isOwner: true,
  operations: [
    "MANAGE_WORKSPACE",
    "MANAGE_LABELS",
    "MANAGE_PERMISSIONS",
    "TURN_MODULES_ON_AND_OFF",
    "documents.MANAGE_CATEGORIES",
    "timeOff.MANAGE_SETTINGS",
  ],
};

function menuFor(
  me: Parameters<typeof settingsMenuOf>[0],
  parts: Parameters<typeof settingsMenuOf>[2] = [],
  moduleOptions: Parameters<typeof settingsMenuOf>[3] = [],
) {
  return settingsMenuOf(me, "SELF_HOSTED", parts, moduleOptions);
}

/** The menu as its labels: each entry with its pages. */
function outlineOf({ company, modules, personal }: ReturnType<typeof settingsMenuOf>) {
  const labels = (entries: typeof company) =>
    Object.fromEntries(entries.map(({ label, pages }) => [label, pages.map((page) => page.label)]));
  return { company: labels(company), modules: labels(modules), personal: labels(personal) };
}

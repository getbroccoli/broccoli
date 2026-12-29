import type { AppPageDeclaration } from "@getbroccoli/sdk/module";
import { expect, it } from "vitest";
import { z } from "zod";

import { fleet, garage } from "#test/support";

import { appMenuOf } from "./appMenu";
import { type AppPageModule, checkAppPages } from "./checkAppPages";

const jobs = {
  path: "/jobs",
  frame: "app",
  menu: { label: "Jobs", position: 10 },
  catalog: "^0.1.5",
  spec: {
    root: "page",
    elements: {
      page: { type: "Page", props: { title: "Jobs" }, children: ["list"] },
      list: {
        type: "RecordList",
        props: {
          recordType: "acme.fleet.Job",
          columns: ["reference"],
          selection: { $bindState: "/selected/job" },
          selectionField: "reference",
        },
        on: {
          select: {
            action: "navigate",
            params: { page: "/jobs/:job", params: { job: { $state: "/selected/job" } } },
          },
        },
        children: [],
      },
    },
  },
} satisfies AppPageDeclaration;

const job = {
  path: "/jobs/:job",
  frame: "app",
  params: { job: { recordType: "acme.fleet.Job", field: "reference" } },
  catalog: "^0.1.5",
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: { $state: "/route/job/title" } },
        children: ["rename"],
      },
      rename: {
        type: "Button",
        props: { label: "Rename" },
        on: {
          press: {
            action: "call",
            params: {
              name: "acme.fleet.renameJob",
              values: { jobId: { $state: "/route/job/id" } },
              then: { navigate: { page: "/jobs/:job", params: { job: { $result: "reference" } } } },
            },
          },
        },
        children: [],
      },
    },
  },
} satisfies AppPageDeclaration;

const renameJob = { params: z.object({}), run: () => Promise.resolve() };
const permissions = {
  profiles: [{ key: "acme.fleet.HR", label: "HR", description: "Sees the HR page.", grants: [] }],
};

function fleetPages(
  appPages: readonly AppPageDeclaration[] = [jobs, job],
  overrides: Partial<AppPageModule> = {},
): AppPageModule {
  return {
    ...fleet({ processes: [], pages: [] }),
    appPages,
    pageActions: { "acme.fleet.renameJob": renameJob },
    ...overrides,
  };
}

function refusal(module: AppPageModule, others: AppPageModule[] = []) {
  try {
    checkAppPages([module, ...others]);
  } catch (error) {
    return (error as Error).message;
  }
  return null;
}

function withElement(page: AppPageDeclaration, key: string, element: object): AppPageDeclaration {
  const spec = page.spec as { root: string; elements: Record<string, object> };
  return { ...page, spec: { ...spec, elements: { ...spec.elements, [key]: element } } };
}

it("returns the pages with their paths parsed and record params", () => {
  const [list, detail] = checkAppPages([fleetPages()]);

  expect(list).toMatchObject({
    moduleId: "acme.fleet",
    path: "/jobs",
    menu: jobs.menu,
    recordParams: {},
  });
  expect(detail).toMatchObject({
    menu: null,
    recordParams: { job: { recordType: "acme.fleet.Job", field: "reference" } },
  });
});

it("refuses a path Broccoli cannot route", () => {
  expect(refusal(fleetPages([{ ...jobs, path: "/jobs/" }]))).toBe(
    'Module acme.fleet: page /jobs/ has path segment "", which is neither lowercase letters, digits and dashes nor a :param.',
  );
});

it("refuses a frame other than app", () => {
  expect(refusal(fleetPages([{ ...jobs, frame: "full" as "app" }]))).toBe(
    "Module acme.fleet: page /jobs has frame full, which is not app.",
  );
});

it("refuses a page whose address another module's page already answers", () => {
  const other = {
    ...garage,
    dependsOn: ["acme.fleet"],
    appPages: [{ ...job, path: "/jobs/:id", params: {}, spec: jobs.spec }],
  };
  const fleetJobs = fleetPages([jobs, job]);

  expect(refusal(fleetJobs, [other])).toBe(
    "Module acme.garage: page /jobs/:id has the address of page /jobs/:job of module acme.fleet.",
  );
});

it("refuses a menu entry without a position, which a module written in JavaScript may leave out", () => {
  const unplaced = { ...jobs, menu: { label: "Jobs" } } as AppPageDeclaration;
  expect(refusal(fleetPages([unplaced, job]))).toBe(
    "Module acme.fleet: page /jobs has a menu entry without a position.",
  );
});

it("refuses a menu entry on a page with params", () => {
  expect(refusal(fleetPages([jobs, { ...job, menu: { label: "Job", position: 1 } }]))).toBe(
    "Module acme.fleet: page /jobs/:job has a menu entry, but its path has params.",
  );
});

it("keeps a menu entry whose requiresProfile the module declares", () => {
  const menu = { ...jobs.menu, requiresProfile: "HR" };
  const gated = { ...jobs, menu };

  const pages = checkAppPages([fleetPages([gated, job], { permissions })]);

  expect(appMenuOf(pages)).toEqual([
    { ...menu, path: "/jobs", moduleId: "acme.fleet", tabPages: [] },
  ]);
});

it("keeps a menu entry that still names the retired management section, without the section", () => {
  const menu = { ...jobs.menu, requiresProfile: "HR" };
  const gated = { ...jobs, menu: { ...menu, section: "MANAGEMENT" as const } };

  const pages = checkAppPages([fleetPages([gated, job], { permissions })]);

  expect(appMenuOf(pages)).toEqual([
    { ...menu, path: "/jobs", moduleId: "acme.fleet", tabPages: [] },
  ]);
});

it("refuses an array for a management menu entry's requiresProfile", () => {
  const menu = {
    ...jobs.menu,
    section: "MANAGEMENT" as const,
    requiresProfile: ["HR"] as unknown as string,
  };

  expect(() => checkAppPages([fleetPages([{ ...jobs, menu }, job], { permissions })])).toThrow(
    "has a menu entry with a non-string requiresProfile",
  );
});

it("refuses a management menu entry without requiresProfile", () => {
  const managed = { ...jobs, menu: { ...jobs.menu, section: "MANAGEMENT" as const } };

  expect(refusal(fleetPages([managed, job]))).toBe(
    "Module acme.fleet: page /jobs has a menu entry in section MANAGEMENT without requiresProfile.",
  );
});

it("refuses a menu entry in an unknown section", () => {
  const menu = { ...jobs.menu, section: "SIDEBAR" as "MAIN" };

  expect(refusal(fleetPages([{ ...jobs, menu }, job]))).toBe(
    "Module acme.fleet: page /jobs has a menu entry whose section is not MAIN or MANAGEMENT.",
  );
});

it("refuses a management menu entry requiring a profile the module does not declare", () => {
  const menu = { ...jobs.menu, section: "MANAGEMENT" as const, requiresProfile: "Manager" };

  expect(refusal(fleetPages([{ ...jobs, menu }, job], { permissions }))).toBe(
    "Module acme.fleet: page /jobs has a menu entry whose requiresProfile does not name a profile declared by the module.",
  );
});

it("reports every refused page", () => {
  const framed = { ...jobs, frame: "full" as "app" };
  const listed = { ...job, menu: { label: "Job", position: 1 } };

  expect(refusal(fleetPages([framed, listed]))).toBe(
    "Module acme.fleet: page /jobs has frame full, which is not app.\n" +
      "Module acme.fleet: page /jobs/:job has a menu entry, but its path has params.",
  );
});

it("refuses a blank menu label", () => {
  expect(refusal(fleetPages([{ ...jobs, menu: { label: " ", position: 1 } }, job]))).toBe(
    "Module acme.fleet: page /jobs has a blank menu label.",
  );
});

it("refuses a menu entry with a non-string label", () => {
  const menu = {
    ...jobs.menu,
    label: 42 as unknown as string,
    section: "MANAGEMENT" as const,
    requiresProfile: "HR",
  };

  expect(refusal(fleetPages([{ ...jobs, menu }, job], { permissions }))).toBe(
    "Module acme.fleet: page /jobs has a menu entry with a non-string label.",
  );
});

it("refuses an unknown menu icon", () => {
  const menu = { ...jobs.menu, icon: "rocket" as never };

  expect(() => checkAppPages([fleetPages([{ ...jobs, menu }, job])])).toThrow(
    'menu icon "rocket" is not one of: kanban, list-checks,',
  );
});

it("refuses a param its path does not name", () => {
  const params = { ...job.params, truck: { recordType: "acme.fleet.Truck" } };

  expect(refusal(fleetPages([jobs, { ...job, params }]))).toBe(
    "Module acme.fleet: page /jobs/:job has param truck, which its path does not name.",
  );
});

it("refuses a param of a record type the module does not reach", () => {
  const params = { job: { recordType: "acme.garage.Truck" } };

  expect(refusal(fleetPages([jobs, { ...job, params }]), [garage])).toBe(
    "Module acme.fleet: page /jobs/:job has param job of record type acme.garage.Truck, which has no record port in the module or a module it depends on.",
  );
});

it.each(["notes", "date", "missing"])("refuses finding a param by field %s", (field) => {
  const params = { job: { recordType: "acme.fleet.Job", field } };

  expect(refusal(fleetPages([jobs, { ...job, params }]))).toBe(
    `Module acme.fleet: page /jobs/:job finds param job by field ${field}, which is no filterable text field of acme.fleet.Job.`,
  );
});

it("refuses a catalog this build does not satisfy", () => {
  expect(refusal(fleetPages([{ ...jobs, catalog: "^9.0.0" }, job]))).toMatch(
    /^Module acme\.fleet: page \/jobs needs page catalog \^9\.0\.0, but this build has /,
  );
});

it("refuses a process page's action", () => {
  const done = {
    type: "Button",
    props: { label: "Done" },
    on: { press: { action: "result", params: { result: "done" } } },
    children: [],
  };

  expect(refusal(fleetPages([withElement(jobs, "done", done), job]))).toBe(
    "Module acme.fleet: page /jobs element done runs action result, which pages do not offer.",
  );
});

it("refuses opening a page its module does not declare", () => {
  expect(refusal(fleetPages([jobs]))).toBe(
    "Module acme.fleet: page /jobs element list opens page /jobs/:job, which its module does not declare.",
  );
});

it("refuses opening a page with other params than its path's", () => {
  const open = {
    type: "Button",
    props: { label: "Open" },
    on: { press: { action: "navigate", params: { page: "/jobs/:job", params: {} } } },
    children: [],
  };

  expect(refusal(fleetPages([withElement(jobs, "open", open), job]))).toBe(
    "Module acme.fleet: page /jobs element open opens page /jobs/:job with params none, but it takes job.",
  );
});

it("refuses opening first a page it cannot open in a page's place", () => {
  const first = (page: string) => ({ page, when: () => Promise.resolve(true) });
  const refusalFor = (page: string, other: AppPageDeclaration = job) =>
    refusal(fleetPages([{ ...jobs, opensFirst: first(page) }, other]));

  expect(refusalFor("/setup")).toBe(
    "Module acme.fleet: page /jobs first opens page /setup, which its module does not declare.",
  );
  expect(refusalFor("/jobs/:job")).toBe(
    "Module acme.fleet: page /jobs first opens page /jobs/:job with params none, but it takes job.",
  );
  expect(refusalFor("/jobs")).toBe(
    "Module acme.fleet: page /jobs first opens page /jobs, which opens another first.",
  );
});

it("refuses calling an action its module does not register", () => {
  expect(refusal(fleetPages([jobs, job], { pageActions: {} }))).toBe(
    "Module acme.fleet: page /jobs/:job element rename calls action acme.fleet.renameJob, which its module does not register.",
  );
});

it("refuses a page action named outside its module", () => {
  const pageActions = { "acme.fleet.renameJob": renameJob, "acme.garage.move": renameJob };

  expect(refusal(fleetPages([jobs, job], { pageActions }))).toBe(
    "Module acme.fleet: registers page action acme.garage.move, which must be named acme.fleet.<name>.",
  );
});

it("refuses a page action named deeper than its module, which another module's id could claim", () => {
  const pageActions = { "acme.fleet.renameJob": renameJob, "acme.fleet.garage.move": renameJob };

  expect(refusal(fleetPages([jobs, job], { pageActions }))).toBe(
    "Module acme.fleet: registers page action acme.fleet.garage.move, which must be named acme.fleet.<name>.",
  );
});

it("refuses a list picking a field its record type does not describe", () => {
  const spec = structuredClone(jobs.spec);
  spec.elements.list.props.selectionField = "plate";

  expect(refusal(fleetPages([{ ...jobs, spec }, job]))).toBe(
    "Module acme.fleet: page /jobs element list picks field plate, which acme.fleet.Job does not describe.",
  );
});

it("accepts a list filtered by a value read from the page's state", () => {
  const spec = structuredClone(jobs.spec);
  Object.assign(spec.elements.list.props, {
    filter: [{ field: "truck", equals: { $state: "/route/truck/id" } }],
  });

  expect(refusal(fleetPages([{ ...jobs, spec }, job]))).toBeNull();
});

it("accepts History for a record type its module reaches", () => {
  const history = { type: "History", props: { recordType: "acme.fleet.Job", recordId: "J-1" } };
  expect(refusal(fleetPages([withElement(jobs, "list", history), job]))).toBeNull();
});

it("refuses History for a record type its module does not reach", () => {
  const history = { type: "History", props: { recordType: "acme.garage.Car", recordId: "J-1" } };
  expect(refusal(fleetPages([withElement(jobs, "list", history), job]))).toBe(
    "Module acme.fleet: page /jobs element list names record type acme.garage.Car, which has no record port in the module or a module it depends on.",
  );
});

function jobForm(field: string, on?: object) {
  return withElement(job, "rename", {
    on,
    type: "RecordForm",
    props: {
      recordType: "acme.fleet.Job",
      recordId: { $state: "/route/job/id" },
      fields: [field],
      state: { $bindState: "/edit" },
    },
  });
}

it.each([
  "driver",
  "loaded",
  "status",
  "stops",
  "description",
  "truck",
  "members",
  "reference",
  "notes",
  "date",
])("accepts %s in an app page form", (field) => {
  expect(refusal(fleetPages([jobForm(field)]))).toBeNull();
});

it("accepts an app page form that binds a Markdown field's change to call", () => {
  const change = { action: "call", params: { name: "acme.fleet.renameJob", values: {} } };

  expect(refusal(fleetPages([jobForm("description", { change })]))).toBeNull();
});

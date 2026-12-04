import { expect, it } from "vitest";
import {
  type ModuleGrant,
  type PermissionObject,
  PERMISSION_PROFILES,
} from "@broccoli/sdk/security";

import { assembleProfiles } from "./assembleProfiles";

it("keeps the built-in profiles when a module adds no grants", () => {
  expect(assembleProfiles([{ id: "example" }], fields)).toEqual(PERMISSION_PROFILES);
});

it("adds an all-employee read grant to EMPLOYEE", () => {
  const profiles = assembleProfiles([{ id: "example", grants: [grant] }], fields);

  expect(profiles.EMPLOYEE.grants.at(-1)).toMatchObject({
    key: grant.key,
    scope: "all",
    actions: ["read"],
    sensitiveFields: ["example.salary"],
  });
  expect(profiles.ADMIN.grants).toEqual(PERMISSION_PROFILES.ADMIN.grants);
});

it("allows an EMPLOYEE grant to update direct reports within its built-in all-reports scope", () => {
  const update: ModuleGrant = {
    key: "example.quota.update",
    profile: "EMPLOYEE",
    object: "employee",
    fields: ["example.quota"],
    scope: "direct_reports",
    actions: ["update"],
  };

  expect(
    assembleProfiles([{ id: "example", grants: [update] }], fields).EMPLOYEE.grants.at(-1),
  ).toMatchObject({
    key: update.key,
    actions: ["update"],
    scope: "direct_reports",
  });
});

it("refuses a grant that updates salary without reading it in the same grant", () => {
  const update: ModuleGrant = {
    ...grant,
    profile: "ADMIN",
    key: "example.salary.update",
    actions: ["update"],
  };
  const read: ModuleGrant = { ...grant, profile: "ADMIN", key: "example.salary.read" };

  expect(() => assembleProfiles([{ id: "example", grants: [read, update] }], fields)).toThrow(
    new Error(
      "Module example: grant example.salary.update updates sensitive fields without reading them.",
    ),
  );
});

it.each([
  { name: "read", actions: ["read"] },
  { name: "read and update", actions: ["read", "update"] },
] as const)("accepts a salary grant allowing $name", ({ actions }) => {
  const allowed: ModuleGrant = {
    ...grant,
    profile: "ADMIN",
    key: "example.salary.update",
    actions,
  };

  const profiles = assembleProfiles([{ id: "example", grants: [allowed] }], fields);

  expect(profiles.ADMIN.grants.at(-1)).toMatchObject({
    key: allowed.key,
    sensitiveFields: ["example.salary"],
    actions,
  });
});

it("gives OWNER every assembled ADMIN grant and keeps its reset operation", () => {
  const profiles = assembleProfiles(
    [{ id: "example", grants: [{ ...grant, profile: "ADMIN" }] }],
    fields,
  );

  expect(profiles.ADMIN.grants.at(-1)).toMatchObject({
    key: grant.key,
    sensitiveFields: ["example.salary"],
  });
  expect(profiles.OWNER.grants).toEqual(profiles.ADMIN.grants);
  expect(profiles.OWNER.operations).toEqual([...profiles.ADMIN.operations, "RESET_WORKSPACE"]);
});

it("adds a grant naming OWNER to OWNER alone", () => {
  const profiles = assembleProfiles(
    [{ id: "example", grants: [{ ...grant, profile: "OWNER" }] }],
    fields,
  );

  expect(profiles.OWNER.grants.at(-1)).toMatchObject({ key: grant.key });
  expect(profiles.ADMIN.grants).toEqual(PERMISSION_PROFILES.ADMIN.grants);
  expect(profiles.EMPLOYEE.grants).toEqual(PERMISSION_PROFILES.EMPLOYEE.grants);
});

it("refuses an unknown profile", () => {
  const invalid = { ...grant, profile: "MANAGER" };

  expect(() => assembleProfiles([{ id: "example", grants: [invalid] }], fields)).toThrow(
    new Error(
      "Module example: grant example.x names profile MANAGER, which is not a permission profile.",
    ),
  );
});

it.each(["other.x", "example."])("refuses the grant key %s outside example.<name>", (key) => {
  expect(() => assembleProfiles([{ id: "example", grants: [{ ...grant, key }] }], fields)).toThrow(
    new Error(`Module example: grant ${key} must be keyed example.<name>.`),
  );
});

it("names OWNER when an ADMIN grant repeats the key of an OWNER grant", () => {
  const owner: ModuleGrant = { ...grant, profile: "OWNER" };
  const admin: ModuleGrant = { ...grant, profile: "ADMIN" };

  expect(() => assembleProfiles([{ id: "example", grants: [owner, admin] }], fields)).toThrow(
    new Error("Module example: grant example.x is already a grant of OWNER."),
  );
});

it("refuses a second grant with the same key on ADMIN", () => {
  const admin: ModuleGrant = { ...grant, profile: "ADMIN" };

  expect(() => assembleProfiles([{ id: "example", grants: [admin, admin] }], fields)).toThrow(
    new Error("Module example: grant example.x is already a grant of ADMIN."),
  );
});

it.each([
  { list: "fields", field: "other.quota", kind: "ordinary" },
  { list: "fields", field: "example.salary", kind: "ordinary" },
  { list: "fields", field: "example.taskQuota", kind: "ordinary" },
  { list: "fields", field: "*", kind: "ordinary" },
  { list: "sensitiveFields", field: "example.missing", kind: "sensitive" },
  { list: "sensitiveFields", field: "example.quota", kind: "sensitive" },
])("refuses $field in $list on employee", ({ list, field, kind }) => {
  const invalid = { ...grant, [list]: field === "*" ? "*" : [field] };

  expect(() => assembleProfiles([{ id: "example", grants: [invalid] }], fields)).toThrow(
    new Error(
      `Module example: grant example.x names field ${field}, which is not one of its own ${kind} fields on employee.`,
    ),
  );
});

it("refuses a module whose grants are null", () => {
  expect(() => assembleProfiles([{ id: "example", grants: null }], fields)).toThrow(
    new Error("Module example: grants must be a list of grants."),
  );
});

it("refuses a module grant with no actions", () => {
  const empty = { ...grant, key: "example.empty", actions: [] };

  expect(() => assembleProfiles([{ id: "example", grants: [empty] }], fields)).toThrow(
    new Error("Module example: grant example.empty has an invalid actions."),
  );
});

it("names the malformed grant and its first invalid property", () => {
  const invalid = { ...grant, actions: "read", fields: false };

  expect(() => assembleProfiles([{ id: "example", grants: [invalid] }], fields)).toThrow(
    new Error("Module example: grant example.x has an invalid actions."),
  );
});

it.each([
  { actions: ["drive"], scope: "self", property: "actions.0" },
  { actions: ["read"], scope: "slef", property: "scope" },
])(
  "refuses an invalid $property in a grant on the module's own jobs",
  ({ actions, scope, property }) => {
    const invalid = {
      key: "acme.fleet.job.read.self",
      profile: "EMPLOYEE",
      object: "acme.fleet.job",
      actions,
      scope,
    };

    expect(() => assembleProfiles([{ id: "acme.fleet", grants: [invalid] }], [])).toThrow(
      new Error(`Module acme.fleet: grant acme.fleet.job.read.self has an invalid ${property}.`),
    );
  },
);

it("identifies a malformed entry without a key by its position", () => {
  expect(() => assembleProfiles([{ id: "example", grants: [grant, null] }], fields)).toThrow(
    new Error("Module example: grant #2 has an invalid grant."),
  );
});

it("refuses the first action beyond EMPLOYEE's built-in scope", () => {
  const invalid: ModuleGrant = { ...grant, actions: ["read", "update", "delete"] };

  expect(() => assembleProfiles([{ id: "example", grants: [invalid] }], fields)).toThrow(
    new Error(
      "Module example: grant example.x gives update on employee with scope all, beyond what EMPLOYEE holds.",
    ),
  );
});

it("adds a self read grant on the module's own jobs to EMPLOYEE", () => {
  const read = {
    key: "acme.fleet.job.read.self",
    object: "acme.fleet.job",
    actions: ["read"],
    scope: "self",
  };
  const profiles = assembleProfiles(
    [{ id: "acme.fleet", grants: [{ profile: "EMPLOYEE", ...read }] }],
    [],
  );

  expect(profiles.EMPLOYEE.grants).toContainEqual(read);
});

it("refuses a module grant beyond what EMPLOYEE holds on another module's jobs", () => {
  const read = {
    profile: "EMPLOYEE",
    key: "acme.fleet.x",
    object: "other.fleet.job",
    actions: ["read"],
    scope: "all",
  };

  expect(() => assembleProfiles([{ id: "acme.fleet", grants: [read] }], [])).toThrow(
    new Error(
      "Module acme.fleet: grant acme.fleet.x gives read on other.fleet.job with scope all, beyond what EMPLOYEE holds.",
    ),
  );
});

it("adds module profiles after the built-ins in module and declaration order", () => {
  const profiles = assembleProfiles(
    [
      {
        id: "other",
        permissions: { profiles: [{ ...dispatcher, key: "other.READER", grants: [] }] },
      },
      {
        ...fleet,
        permissions: { profiles: [dispatcher, { ...dispatcher, key: "acme.fleet.BOOKER" }] },
      },
    ],
    [],
  );

  expect(Object.keys(profiles)).toEqual([
    "EMPLOYEE",
    "ADMIN",
    "OWNER",
    "other.READER",
    "acme.fleet.DISPATCHER",
    "acme.fleet.BOOKER",
  ]);
  expect(profiles["acme.fleet.DISPATCHER"]).toEqual({
    builtIn: false,
    label: "Dispatcher",
    description: "Plans every truck's jobs.",
    grants: [readJobs, readTrucks],
    operations: [],
  });
});

it("gives admins and the owner every action once per module-owned object before added grants", () => {
  const profiles = assembleProfiles(
    [
      {
        ...fleet,
        objects: [readJobs.object, "employee", readJobs.object, "other.truck", readTrucks.object],
        permissions: { grants: { ADMIN: [readJobs] } },
      },
    ],
    [],
  );

  const automatic = [readJobs.object, readTrucks.object].map((object) => ({
    key: `${object}.manage.all`,
    object,
    actions: ["create", "read", "update", "delete", "act_as"],
    scope: "all",
    fields: "*",
  }));
  expect(profiles.ADMIN.grants).toEqual([
    ...PERMISSION_PROFILES.ADMIN.grants,
    ...automatic,
    readJobs,
  ]);
  expect(profiles.OWNER.grants).toEqual(profiles.ADMIN.grants);
  expect(profiles.EMPLOYEE.grants).toEqual(PERMISSION_PROFILES.EMPLOYEE.grants);
});

it("adds both root and nested grants from the same module to EMPLOYEE", () => {
  const profiles = assembleProfiles(
    [
      {
        ...fleet,
        grants: [{ ...readJobs, profile: "EMPLOYEE" }],
        permissions: { grants: { EMPLOYEE: [readTrucks] } },
      },
    ],
    [],
  );

  expect(profiles.EMPLOYEE.grants).toContainEqual(readJobs);
  expect(profiles.EMPLOYEE.grants).toContainEqual(readTrucks);
});

it("refuses a nested grant for an unknown built-in profile", () => {
  expect(() =>
    assembleProfiles([{ ...fleet, permissions: { grants: { MANAGER: [readJobs] } } }], []),
  ).toThrow(
    new Error(
      "Module acme.fleet: grant acme.fleet.job.read.all names profile MANAGER, which is not a permission profile.",
    ),
  );
});

it("refuses a module whose permissions.profiles is not a list", () => {
  expect(() => assembleFleetProfiles(dispatcher)).toThrow(
    new Error("Module acme.fleet: permissions.profiles must be a list of profiles."),
  );
});

it.each(["DISPATCHER", "acme.fleet.", "acme.fleet.dispatcher", "acme.other.DISPATCHER"])(
  "refuses the module profile key %s",
  (key) => {
    expect(() => assembleFleetProfiles([{ ...dispatcher, key }])).toThrow(
      new Error(
        `Module acme.fleet: profile ${key} must be keyed acme.fleet.<NAME>, NAME in capitals.`,
      ),
    );
  },
);

it("refuses a repeated module profile key", () => {
  expect(() => assembleFleetProfiles([dispatcher, dispatcher])).toThrow(
    new Error("Module acme.fleet: profile acme.fleet.DISPATCHER is declared twice."),
  );
});

it("refuses an operations property even when the module profile lists no operations", () => {
  expect(() => assembleFleetProfiles([{ ...dispatcher, operations: [] }])).toThrow(
    new Error(
      "Module acme.fleet: profile acme.fleet.DISPATCHER holds operations, which only built-in profiles hold.",
    ),
  );
});

it.each([
  { property: "label", invalid: { label: 7 } },
  { property: "description", invalid: { description: false } },
  { property: "grants", invalid: { grants: {} } },
])("names the invalid module profile property $property", ({ property, invalid }) => {
  expect(() => assembleFleetProfiles([{ ...dispatcher, ...invalid }])).toThrow(
    new Error(`Module acme.fleet: profile acme.fleet.DISPATCHER has an invalid ${property}.`),
  );
});

it("names the invalid scope by its path inside the profile's grants", () => {
  const grant = { ...readJobs, scope: "slef" };

  expect(() => assembleFleetProfiles([{ ...dispatcher, grants: [grant] }])).toThrow(
    new Error("Module acme.fleet: profile acme.fleet.DISPATCHER has an invalid grants.0.scope."),
  );
});

it("refuses a module profile grant keyed outside the module", () => {
  expect(() =>
    assembleFleetProfiles([{ ...dispatcher, grants: [{ ...readJobs, key: "job.all" }] }]),
  ).toThrow(
    new Error(
      "Module acme.fleet: profile acme.fleet.DISPATCHER grant job.all must be keyed acme.fleet.<name>.",
    ),
  );
});

it("refuses a repeated grant key in one module profile", () => {
  expect(() => assembleFleetProfiles([{ ...dispatcher, grants: [readJobs, readJobs] }])).toThrow(
    new Error(
      "Module acme.fleet: profile acme.fleet.DISPATCHER grant acme.fleet.job.read.all is declared twice.",
    ),
  );
});

it.each(["employee", "time_off", "acme.other.job", "acme.fleet.undeclared"])(
  "refuses a module profile grant naming the unowned object %s",
  (object) => {
    const grant = { ...readJobs, key: "acme.fleet.employee.read", object };
    expect(() =>
      assembleProfiles(
        [
          {
            ...fleet,
            objects: [...fleet.objects, "employee", "time_off", "acme.other.job"],
            permissions: { profiles: [{ ...dispatcher, grants: [grant] }] },
          },
        ],
        [],
      ),
    ).toThrow(
      new Error(
        `Module acme.fleet: profile acme.fleet.DISPATCHER grant acme.fleet.employee.read names object ${object}, which is not one of the module's own objects.`,
      ),
    );
  },
);

function assembleFleetProfiles(profiles: unknown) {
  return assembleProfiles([{ ...fleet, permissions: { profiles } }], []);
}

const readJobs = {
  key: "acme.fleet.job.read.all",
  object: "acme.fleet.job" as PermissionObject,
  actions: ["read"],
  scope: "all",
} as const;
const readTrucks = {
  ...readJobs,
  key: "acme.fleet.truck.read.all",
  object: "acme.fleet.truck" as PermissionObject,
};
const fleet = { id: "acme.fleet", objects: [readJobs.object, readTrucks.object] };
const dispatcher = {
  key: "acme.fleet.DISPATCHER",
  label: "Dispatcher",
  description: "Plans every truck's jobs.",
  grants: [readJobs, readTrucks],
};

const grant: ModuleGrant = {
  profile: "EMPLOYEE",
  key: "example.x",
  object: "employee",
  actions: ["read"],
  scope: "all",
  sensitiveFields: ["example.salary"],
};

const fields = [
  { id: "example.salary", module: "example", object: "employee", sensitive: true },
  { id: "example.quota", module: "example", object: "employee", sensitive: false },
  { id: "example.taskQuota", module: "example", object: null, sensitive: false },
  { id: "other.quota", module: "other", object: "employee", sensitive: false },
] as const;

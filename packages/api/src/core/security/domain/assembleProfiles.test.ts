import { expect, it } from "vitest";
import { type ModuleGrant, PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

import { assembleProfiles, declaredOperations } from "./assembleProfiles";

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
  expect(profiles.OWNER.operations).toEqual([
    ...profiles.ADMIN.operations,
    "RESET_WORKSPACE",
    "DEVELOP_MODULES",
  ]);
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
      "Module example: grant example.x names profile MANAGER, which is not a built-in profile.",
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

it("reports every grant that names fields it cannot", () => {
  const grants = [
    { ...grant, fields: "*" as const },
    { ...grant, key: "example.y", fields: "*" as const },
  ];

  expect(() => assembleProfiles([{ id: "example", grants }], fields)).toThrow(
    new Error(
      "Module example: grant example.x names field *, which is not one of its own ordinary fields on employee.\n" +
        "Module example: grant example.y names field *, which is not one of its own ordinary fields on employee.",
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

it("gives a declared operation to ADMIN and OWNER, never to EMPLOYEE or the module's profiles", () => {
  const profiles = assembleProfiles(
    [{ id: "example", permissions: { operations: [operation], profiles: [dispatcher] } }],
    fields,
  );

  expect(profiles.ADMIN.operations).toEqual([
    ...PERMISSION_PROFILES.ADMIN.operations,
    operation.key,
  ]);
  expect(profiles.OWNER.operations).toEqual([
    ...profiles.ADMIN.operations,
    "RESET_WORKSPACE",
    "DEVELOP_MODULES",
  ]);
  expect(profiles.EMPLOYEE.operations).toEqual([]);
  expect(profiles["example.DISPATCHER"]?.operations).toEqual([]);
});

it("lists each declared operation with its module, label and description", () => {
  expect(declaredOperations([{ id: "example", permissions: { operations: [operation] } }])).toEqual(
    [{ ...operation, module: "example" }],
  );
});

it.each(["other.MANAGE_SETTINGS", "example.manage_settings", "MANAGE_WORKSPACE"])(
  "refuses the operation key %s outside example.<NAME>",
  (key) => {
    const declared = { id: "example", permissions: { operations: [{ ...operation, key }] } };

    expect(() => assembleProfiles([declared], fields)).toThrow(
      new Error(`Module example: operation ${key} must be keyed example.<NAME>, NAME in capitals.`),
    );
  },
);

it("refuses an operation declared twice", () => {
  const declared = { id: "example", permissions: { operations: [operation, operation] } };

  expect(() => assembleProfiles([declared], fields)).toThrow(
    new Error("Module example: operation example.MANAGE_SETTINGS is declared twice."),
  );
});

it("refuses an operation without a label", () => {
  const declared = { id: "example", permissions: { operations: [{ ...operation, label: "" }] } };

  expect(() => assembleProfiles([declared], fields)).toThrow(
    new Error("Module example: operation example.MANAGE_SETTINGS has an invalid label."),
  );
});

const operation = {
  key: "example.MANAGE_SETTINGS",
  label: "Example settings",
  description: "Change the example settings.",
};

const dispatcher = {
  key: "example.DISPATCHER",
  label: "Dispatcher",
  description: "Plans jobs.",
  grants: [],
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

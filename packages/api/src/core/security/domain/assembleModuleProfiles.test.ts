import { expect, it } from "vitest";
import { type PermissionObject, PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

import { assembleProfiles } from "./assembleProfiles";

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
      "Module acme.fleet: permissions.grants names profile MANAGER, which is not a built-in profile.",
    ),
  );
});

it("refuses an unknown built-in profile even when its grant list is empty", () => {
  expect(() =>
    assembleProfiles([{ id: "acme.fleet", permissions: { grants: { ADMN: [] } } }], []),
  ).toThrow(
    new Error(
      "Module acme.fleet: permissions.grants names profile ADMN, which is not a built-in profile.",
    ),
  );
});

it("refuses a list as the module's permissions declaration", () => {
  expect(() => assembleProfiles([{ id: "acme.fleet", permissions: [] }], [])).toThrow(
    new Error("Module acme.fleet: permissions must be an object."),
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

it("lets a module profile give every ordinary field of the module's own object", () => {
  const updateJobs = {
    ...readJobs,
    key: "acme.fleet.job.update",
    actions: ["update"],
    fields: "*",
  };

  const profiles = assembleFleetProfiles([{ ...dispatcher, grants: [updateJobs] }]);

  expect(profiles["acme.fleet.DISPATCHER"]!.grants).toEqual([updateJobs]);
});

it.each(["employee", "acme.other.job"])(
  "refuses a module profile giving every field of the unowned object %s",
  (object) => {
    const grant = { ...readJobs, key: "acme.fleet.x", object, fields: "*" };
    expect(() =>
      assembleProfiles(
        [
          {
            ...fleet,
            objects: [...fleet.objects, object],
            permissions: { profiles: [{ ...dispatcher, grants: [grant] }] },
          },
        ],
        [],
      ),
    ).toThrow(
      new Error(
        `Module acme.fleet: profile acme.fleet.DISPATCHER grant acme.fleet.x names object ${object}, which is not one of the module's own objects.`,
      ),
    );
  },
);

it("refuses a module profile giving every sensitive field of its own object", () => {
  const grant = { ...readJobs, fields: "*", sensitiveFields: ["*"] };

  expect(() =>
    assembleProfiles(
      [{ ...fleet, permissions: { profiles: [{ ...dispatcher, grants: [grant] }] } }],
      [secretJobField],
    ),
  ).toThrow(
    new Error(
      "Module acme.fleet: profile acme.fleet.DISPATCHER grant acme.fleet.job.read.all names field *, which is not one of its own sensitive fields on acme.fleet.job.",
    ),
  );
});

it("refuses a module profile naming another module's sensitive field beside every ordinary field", () => {
  const grant = { ...readJobs, fields: "*", sensitiveFields: ["acme.other.secret"] };
  const foreign = { ...secretJobField, id: "acme.other.secret", module: "acme.other" };

  expect(() =>
    assembleProfiles(
      [{ ...fleet, permissions: { profiles: [{ ...dispatcher, grants: [grant] }] } }],
      [foreign],
    ),
  ).toThrow(
    new Error(
      "Module acme.fleet: profile acme.fleet.DISPATCHER grant acme.fleet.job.read.all names field acme.other.secret, which is not one of its own sensitive fields on acme.fleet.job.",
    ),
  );
});

it("refuses a grant added to a built-in profile giving every field of the module's own object", () => {
  const grant = { ...readJobs, key: "acme.fleet.job.update", actions: ["update"], fields: "*" };

  expect(() =>
    assembleProfiles([{ ...fleet, permissions: { grants: { EMPLOYEE: [grant] } } }], []),
  ).toThrow(
    new Error(
      "Module acme.fleet: grant acme.fleet.job.update names field *, which is not one of its own ordinary fields on acme.fleet.job.",
    ),
  );
});

it("keeps a module profile's core grants from its manifest", () => {
  const readBankAccounts = {
    key: "acme.fleet.bank_account.read.all",
    object: "bank_account",
    actions: ["read"],
    scope: "all",
  };

  const profiles = assembleFleetProfiles([
    { ...dispatcher, grants: [], coreGrants: [readBankAccounts] },
  ]);

  expect(profiles["acme.fleet.DISPATCHER"]?.grants).toEqual([readBankAccounts]);
});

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
const secretJobField = {
  id: "acme.fleet.secret",
  module: "acme.fleet",
  object: readJobs.object,
  sensitive: true,
};
const dispatcher = {
  key: "acme.fleet.DISPATCHER",
  label: "Dispatcher",
  description: "Plans every truck's jobs.",
  grants: [readJobs, readTrucks],
};

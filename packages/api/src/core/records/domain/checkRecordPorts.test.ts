import { expect, it } from "vitest";
import { pgTable, text, uuid } from "@getbroccoli/sdk/db";
import { customFieldsColumn, recordCustomFields } from "@getbroccoli/sdk/records";
import type {
  FieldDescription,
  RecordStorage,
  RecordType,
  RecordTypeRegistration,
} from "@getbroccoli/sdk/records";
import type { PermissionObject } from "@getbroccoli/sdk/security";

import { checkRecordPorts } from "./index";

it("accepts a link to a port of the same module", () => {
  expect(() =>
    checkRecordPorts([fleet({ [job]: linkedJob(truck), [truck]: truckRegistration })]),
  ).not.toThrow();
});

it("accepts a link to a port of a declared dependency", () => {
  expect(() =>
    checkRecordPorts([fleet({ [job]: linkedJob("acme.garage.Truck") }, ["acme.garage"]), garage]),
  ).not.toThrow();
});

it.for([
  {
    field: { name: "truck", label: "Truck", kind: "link", to: "acme.fleet.Truck" },
    declared: "employee",
    expected: "acme.fleet.Truck",
  },
  {
    field: { name: "driver", label: "Driver", kind: "person" },
    declared: "example",
    expected: "employee",
  },
] as const)(
  "refuses a declared reference that disagrees with the $field.name port field",
  ({ field, declared, expected }) => {
    const registration = { ...jobWith(field), references: { [field.name]: declared } };

    expect(() =>
      checkRecordPorts([fleet({ [job]: registration, [truck]: truckRegistration })]),
    ).toThrow(
      new Error(
        `Module acme.fleet: record type acme.fleet.Job field ${field.name} must reference ${expected}, as its port field does.`,
      ),
    );
  },
);

it("accepts a declared reference to the port field's linked truck type", () => {
  const registration = { ...linkedJob(truck), references: { truck: truck as RecordType } };

  expect(() =>
    checkRecordPorts([fleet({ [job]: registration, [truck]: truckRegistration })]),
  ).not.toThrow();
});

it("refuses a port outside the module's namespace", () => {
  expect(() => checkRecordPorts([fleet({ Job: jobRegistration })])).toThrow(
    new Error(
      "Module acme.fleet: record type Job must be named acme.fleet.<Name> to offer the record port.",
    ),
  );
});

it("reports every record type with a malformed port", () => {
  expect(() =>
    checkRecordPorts([fleet({ Job: jobRegistration, Truck: truckRegistration })]),
  ).toThrow(
    new Error(
      "Module acme.fleet: record type Job must be named acme.fleet.<Name> to offer the record port.\n" +
        "Module acme.fleet: record type Truck must be named acme.fleet.<Name> to offer the record port.",
    ),
  );
});

it.for([
  { method: "list", value: "list" },
  { method: "read", value: undefined },
])("refuses a port without a callable $method", ({ method, value }) => {
  const registration = {
    ...jobRegistration,
    port: { ...jobPort, [method]: value },
  } as unknown as RecordTypeRegistration;

  expect(() => checkRecordPorts([fleet({ [job]: registration })])).toThrow(
    new Error("Module acme.fleet: record type acme.fleet.Job port must offer list and read."),
  );
});

it("requires the title to name a text field", () => {
  const port = {
    ...jobPort,
    title: "date",
    fields: [{ name: "date", label: "Date", kind: "date" }],
  } as const;

  expect(() => checkRecordPorts([fleet({ [job]: { ...jobRegistration, port } })])).toThrow(
    new Error(
      "Module acme.fleet: record type acme.fleet.Job names title date, which is not one of its text fields.",
    ),
  );
});

it("refuses a link whose target declares a null port", () => {
  const target = { ...truckRegistration, port: null } as unknown as RecordTypeRegistration;

  expect(() => checkRecordPorts([fleet({ [job]: linkedJob(truck), [truck]: target })])).toThrow(
    new Error(
      "Module acme.fleet: record type acme.fleet.Job field truck must link to a record type with a port of this module or one it depends on.",
    ),
  );
});

it("requires a port to describe its fields in an array", () => {
  const registration = {
    ...jobRegistration,
    port: { ...jobPort, fields: undefined },
  } as unknown as RecordTypeRegistration;

  expect(() => checkRecordPorts([fleet({ [job]: registration })])).toThrow(
    new Error("Module acme.fleet: record type acme.fleet.Job port must describe its fields."),
  );
});

it("refuses duplicate field names", () => {
  const driver = { name: "driver", label: "Driver", kind: "person" } as const;

  expect(() => checkRecordPorts([fleet({ [job]: jobWith(driver, driver) })])).toThrow(
    new Error("Module acme.fleet: record type acme.fleet.Job has two fields named driver."),
  );
});

it("requires a port with a groupable field to count its groups", () => {
  const driver = {
    name: "driver",
    label: "Driver",
    kind: "person",
    filterable: true,
    groupable: true,
  } as const;

  expect(() => checkRecordPorts([fleet({ [job]: jobWith(driver) })])).toThrow(
    new Error(
      "Module acme.fleet: record type acme.fleet.Job marks driver groupable without groups.",
    ),
  );
});

it("refuses a module field of the labels kind even when the record type has labels off", () => {
  const registration = jobWith({ name: "tags", label: "Tags", kind: "labels" });

  expect(() => checkRecordPorts([fleet({ [job]: registration })])).toThrow(
    "field tags uses the labels kind reserved for core",
  );
});

it("refuses a field of a kind Broccoli doesn't know", () => {
  const contact = {
    name: "contact",
    label: "Contact",
    kind: "email",
  } as unknown as FieldDescription;

  expect(() => checkRecordPorts([fleet({ [job]: jobWith(contact) })])).toThrow(
    new Error(
      "Module acme.fleet: record type acme.fleet.Job field contact has kind email, which is not a field kind.",
    ),
  );
});

it.for([
  { reason: "absent", to: undefined },
  { reason: "unregistered", to: "acme.fleet.Missing" },
  { reason: "registered without a port", to: "acme.fleet.Legacy" },
  { reason: "owned by an undeclared dependency", to: "acme.garage.Truck" },
])("refuses a link whose target is $reason", ({ to }) => {
  const module = fleet({ [job]: linkedJob(to), "acme.fleet.Legacy": scoped });

  expect(() => checkRecordPorts([module, garage])).toThrow(
    new Error(
      "Module acme.fleet: record type acme.fleet.Job field truck must link to a record type with a port of this module or one it depends on.",
    ),
  );
});

it("accepts an own-reading port naming its permission object", () => {
  const registration = { ...ownReading, port: { ...jobPort, object: jobObject } };

  expect(() => checkRecordPorts([fleet({ [job]: registration })])).not.toThrow();
});

it("requires an own-reading port to name its permission object", () => {
  const registration = { ...ownReading, port: jobPort } as unknown as RecordTypeRegistration;

  expect(() => checkRecordPorts([fleet({ [job]: registration })])).toThrow(
    new Error(
      "Module acme.fleet: record type acme.fleet.Job reads its own records, so its port must name its permission object.",
    ),
  );
});

it.for([
  { reason: "missing", columns: {} },
  { reason: "undefined", columns: { description: undefined } },
])("refuses an editable field whose storage column is $reason", ({ columns }) => {
  const { port } = jobWith({ name: "description", label: "Description", kind: "text" });
  const storage = {
    ...jobStorage,
    columns: { ...jobStorage.columns, ...columns } as unknown as RecordStorage["columns"],
  };
  const registration = {
    ...ownReading,
    editableFields: ["description"],
    port: { ...port, object: jobObject, storage },
  };

  expect(() => checkRecordPorts([fleet({ [job]: registration })])).toThrow(
    new Error("Module acme.fleet: Job's editable field description has no column in its storage."),
  );
});

it("accepts an editable field with a storage column", () => {
  const registration = editableJob("reference");

  expect(() => checkRecordPorts([fleet({ [job]: registration })])).not.toThrow();
});

it("accepts an editable custom field without a storage column of its own", () => {
  const registration = editableJob("custom.warrantyEnd");
  const customFields = recordCustomFields({ port: jobPort, id: jobs.id, column: jobs.fields });

  expect(() =>
    checkRecordPorts([fleet({ [job]: { ...registration, customFields } })]),
  ).not.toThrow();
});

it("accepts an editable field on a port without storage", () => {
  const registration = {
    ...jobRegistration,
    permissions: { ...scoped.permissions, editableFields: ["reference"] },
  };

  expect(() => checkRecordPorts([fleet({ [job]: registration })])).not.toThrow();
});

const job = "acme.fleet.Job";
const truck = "acme.fleet.Truck";
const jobObject = "acme.fleet.job" as PermissionObject;
const basics = {
  graphqlType: "RecordRow",
  canonicalId: (id: string) => id,
  loadRecords: () => Promise.resolve(new Map()),
};
const scoped = {
  ...basics,
  subjectsOf: () => Promise.resolve(new Map()),
  permissions: { object: jobObject, editableFields: [] },
};
const ownReading = { ...basics, readableIds: () => Promise.resolve(new Set<string>()) };
const jobPort = {
  label: "Job",
  labelPlural: "Jobs",
  title: "reference",
  fields: [{ name: "reference", label: "Reference", kind: "text" }],
  list: () => {
    throw new Error("Unexpected list");
  },
  read: () => {
    throw new Error("Unexpected read");
  },
} as const;
const jobRegistration = { ...scoped, port: jobPort };
const truckRegistration = {
  ...scoped,
  permissions: { object: "acme.fleet.truck" as PermissionObject, editableFields: [] },
  port: {
    ...jobPort,
    label: "Truck",
    labelPlural: "Trucks",
    title: "plate",
    fields: [{ name: "plate", label: "Plate", kind: "text" }],
  },
} as const;
const garageTypes: Record<string, RecordTypeRegistration> = {
  "acme.garage.Truck": {
    ...truckRegistration,
    permissions: { object: "acme.garage.truck" as PermissionObject, editableFields: [] },
  },
};
const garage = {
  id: "acme.garage",
  dependsOn: [],
  recordTypes: garageTypes,
};

const jobs = pgTable("jobs", {
  id: uuid().primaryKey(),
  reference: text().notNull(),
  fields: customFieldsColumn(),
});
const jobStorage = { table: jobs, id: jobs.id, columns: { reference: jobs.reference } };

function editableJob(field: string) {
  return {
    ...jobRegistration,
    permissions: { ...scoped.permissions, editableFields: [field] },
    port: { ...jobPort, storage: jobStorage },
  };
}

function jobWith(...fields: FieldDescription[]) {
  return { ...scoped, port: { ...jobPort, fields: [...jobPort.fields, ...fields] } };
}

function linkedJob(to?: string) {
  return jobWith({ name: "truck", label: "Truck", kind: "link", ...(to && { to }) });
}

function fleet(recordTypes: Record<string, RecordTypeRegistration>, dependsOn: string[] = []) {
  return { id: "acme.fleet", dependsOn, recordTypes };
}

it.for([
  {
    location: "port",
    registration: jobWith({ name: "attachments", kind: "text", label: "Attachments" }),
  },
  {
    location: "editable fields",
    registration: {
      ...scoped,
      permissions: { ...scoped.permissions, editableFields: ["attachments"] },
    },
  },
])("refuses a reserved attachments field in the $location", ({ registration }) => {
  const enabled = { ...registration, attachments: true };
  expect(() => checkRecordPorts([fleet({ [job]: enabled })])).toThrow(
    new Error(
      "Module acme.fleet: record type acme.fleet.Job turns attachments on and names a field attachments.",
    ),
  );
});

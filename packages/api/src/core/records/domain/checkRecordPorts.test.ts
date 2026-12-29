import { pgTable, sql, text, uuid } from "@getbroccoli/sdk/db";
import { expect, it } from "vitest";
import {
  customFieldsColumn,
  recordCustomFields,
  type FieldDescription,
  type RecordStorage,
  type RecordType,
  type RecordTypeRegistration,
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

it("accepts a link to a core record type with a port", () => {
  expect(() =>
    checkRecordPorts([fleet({ [job]: linkedJob("location") })], { location: truckRegistration }),
  ).not.toThrow();
});

it("refuses a link to a core record type without a port", () => {
  expect(() =>
    checkRecordPorts([fleet({ [job]: linkedJob("location") })], { location: scoped }),
  ).toThrow(
    new Error(
      "Module acme.fleet: record type acme.fleet.Job field truck must link to a record type with a port of core, this module or one it depends on.",
    ),
  );
});

it("accepts a formula field that reads a field of a linked record", () => {
  expect(() =>
    checkRecordPorts([fleet({ [job]: jobWith(truckLink, plate), [truck]: truckRegistration })]),
  ).not.toThrow();
});

it("accepts a filterable formula field whose storage names its expression", () => {
  const registration = jobWith(truckLink, { ...plate, filterable: true });
  const storage = { ...jobStorage, expressions: { plate: sql`'plate'` } };
  const filterable = { ...registration, port: { ...registration.port, storage } };

  expect(() =>
    checkRecordPorts([fleet({ [job]: filterable, [truck]: truckRegistration })]),
  ).not.toThrow();
});

it.for([
  {
    change: { formula: "plate" },
    reason: "field plate must read a link field, a dot, then a field of the linked record",
  },
  {
    change: { formula: "trailer.plate" },
    reason: "field plate reads trailer, which is not one of its link fields",
  },
  {
    change: { formula: "truck.colour" },
    reason: "field plate reads colour, which acme.fleet.Truck does not have",
  },
  {
    change: { kind: "markdown" },
    reason: "field plate must have the kind, to, options and currency of acme.fleet.Truck's plate",
  },
  {
    change: { searchable: true },
    reason: "field plate is a formula field, which cannot be searchable",
  },
  {
    change: { filterable: true },
    reason: "field plate filters, sorts or groups without an expression in its storage",
  },
] as const)("refuses a formula field: $reason", ({ change, reason }) => {
  const field = { ...plate, ...change };
  expect(() =>
    checkRecordPorts([fleet({ [job]: jobWith(truckLink, field), [truck]: truckRegistration })]),
  ).toThrow(new Error(`Module acme.fleet: record type acme.fleet.Job ${reason}.`));
});

it("refuses an editable formula field", () => {
  const registration = jobWith(truckLink, plate);
  const permissions = { ...scoped.permissions, editableFields: ["plate"] };

  expect(() =>
    checkRecordPorts([
      fleet({ [job]: { ...registration, permissions }, [truck]: truckRegistration }),
    ]),
  ).toThrow(
    new Error(
      "Module acme.fleet: record type acme.fleet.Job field plate is a formula field, which cannot be in editableFields.",
    ),
  );
});

it("refuses a formula field as the title", () => {
  const registration = jobWith(truckLink, plate);
  const titled = { ...registration, port: { ...registration.port, title: "plate" } };

  expect(() => checkRecordPorts([fleet({ [job]: titled, [truck]: truckRegistration })])).toThrow(
    new Error(
      "Module acme.fleet: record type acme.fleet.Job field plate is a formula field, which cannot be the title.",
    ),
  );
});

it.for(["reference", "colour"])(
  "refuses an expression for %s, which is no formula field",
  (name) => {
    const registration = jobWith(truckLink, plate);
    const storage = { ...jobStorage, expressions: { [name]: sql`'x'` } };
    const expressed = { ...registration, port: { ...registration.port, storage } };

    expect(() =>
      checkRecordPorts([fleet({ [job]: expressed, [truck]: truckRegistration })]),
    ).toThrow(
      new Error(
        `Module acme.fleet: record type acme.fleet.Job names an expression for ${name}, which is no formula field.`,
      ),
    );
  },
);

it("refuses a formula field that reads another formula field", () => {
  const jobLink = { name: "job", label: "Job", kind: "link", to: job } as const;
  const jobReference = { ...textField("jobReference", "Job"), formula: "job.reference" };
  const trucks = {
    ...truckRegistration,
    port: { ...truckPort, fields: [...truckPort.fields, jobLink, jobReference] },
  };
  const reading = { ...plate, name: "reference2", formula: "truck.jobReference" };

  expect(() =>
    checkRecordPorts([fleet({ [job]: jobWith(truckLink, reading), [truck]: trucks })]),
  ).toThrow(
    new Error(
      "Module acme.fleet: record type acme.fleet.Job field reference2 reads jobReference, which is a formula field.",
    ),
  );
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

it.for([
  { field: "missing", reason: "must name a filterable choice field" },
  { field: "name", reason: "must name a filterable choice field" },
  { field: "stage", reason: "must name a filterable choice field" },
  { field: "status", reason: "names an unknown option done" },
  { field: "status", values: [], reason: "must name at least one option" },
])("refuses closedWhen on $field that $reason", ({ field, values = ["done"], reason }) => {
  const choice = { kind: "choice", options: [{ id: "planned", label: "Planned" }] } as const;
  const registration = jobWith(
    { ...textField("name", "Name"), filterable: true },
    { ...choice, name: "stage", label: "Stage" },
    { ...choice, name: "status", label: "Status", filterable: true },
  );
  const port = { ...registration.port, closedWhen: { field, values } };

  expect(() => checkRecordPorts([fleet({ [job]: { ...registration, port } })])).toThrow(
    new Error(`Module acme.fleet: record type acme.fleet.Job closedWhen on ${field} ${reason}.`),
  );
});

it("refuses a rule naming a field that is not a choice or link", () => {
  const notes = {
    ...textField("notes", "Notes"),
    shownWhen: { field: "reference", values: ["x"] },
  };
  const port = { ...jobPort, fields: [...jobPort.fields, notes] };

  expect(() => checkRecordPorts([fleet({ [job]: { ...jobRegistration, port } })])).toThrow(
    new Error(
      "Module acme.fleet: record type acme.fleet.Job field notes shows when reference holds x, which is not a choice option or link of a field without a rule.",
    ),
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
      "Module acme.fleet: record type acme.fleet.Job field truck must link to a record type with a port of core, this module or one it depends on.",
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

it("refuses a searchable field whose kind cannot be searched", () => {
  const driver = { name: "driver", label: "Driver", kind: "person", searchable: true } as const;

  expect(() => checkRecordPorts([fleet({ [job]: jobWith(driver) })])).toThrow(
    new Error(
      "Module acme.fleet: record type acme.fleet.Job field driver is searchable, which only a text or markdown field can be.",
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
      "Module acme.fleet: record type acme.fleet.Job field truck must link to a record type with a port of core, this module or one it depends on.",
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

it("refuses a record type that registers a property and turns custom fields on", () => {
  const customFields = recordCustomFields({ port: jobPort, id: jobs.id, column: jobs.fields });
  const registration = { ...jobRegistration, property: sharedProperty, customFields };

  expect(() => checkRecordPorts([fleet({ [job]: registration })])).toThrow(
    "Module acme.fleet: record type acme.fleet.Job registers a property and turns custom fields on",
  );
});

it("accepts an editable field on a port without storage", () => {
  const registration = {
    ...jobRegistration,
    permissions: { ...scoped.permissions, editableFields: ["reference"] },
  };

  expect(() => checkRecordPorts([fleet({ [job]: registration })])).not.toThrow();
});

it("accepts distinct columns for money and a similarly named writable field", () => {
  const money = { cost: costColumns };
  const columns = { ...jobStorage.columns, costCurrency: jobs.billingCurrency };
  const registration = editableMoneyJob(
    { ...jobStorage, money, columns },
    textField("costCurrency", "Cost Currency"),
  );

  expect(() => checkRecordPorts([fleet({ [job]: registration })])).not.toThrow();
});

it("refuses two money fields with the same currency column", () => {
  const expense = {
    name: "expense",
    label: "Expense",
    kind: "money",
    currency: "company",
  } as const;
  const money = {
    cost: costColumns,
    expense: { minor: jobs.expenseMinor, currency: jobs.costCurrency },
  };
  const registration = editableMoneyJob({ ...jobStorage, money }, expense);

  expect(() => checkRecordPorts([fleet({ [job]: registration })])).toThrow(Error);
});

it("refuses a money pair that maps both parts to the same column", () => {
  const money = { cost: { minor: jobs.costCurrency, currency: jobs.costCurrency } };
  const registration = editableMoneyJob({ ...jobStorage, money });

  expect(() => checkRecordPorts([fleet({ [job]: registration })])).toThrow(Error);
});

it("refuses a writable scalar field that shares a money column", () => {
  const columns = { ...jobStorage.columns, costCurrency: jobs.costCurrency };
  const registration = editableMoneyJob(
    { ...jobStorage, columns, money: { cost: costColumns } },
    textField("costCurrency", "Cost Currency"),
  );

  expect(() => checkRecordPorts([fleet({ [job]: registration })])).toThrow(Error);
});

it.for([
  { reason: "no columns", plainColumn: false },
  { reason: "only a plain column", plainColumn: true },
])("refuses an editable money field with $reason in its storage", ({ plainColumn }) => {
  const columns = plainColumn
    ? { ...jobStorage.columns, cost: jobs.costMinor }
    : jobStorage.columns;
  const registration = editableMoneyJob({ ...jobStorage, columns });

  expect(() => checkRecordPorts([fleet({ [job]: registration })])).toThrow(
    new Error("Module acme.fleet: Job's editable field cost has no money columns in its storage."),
  );
});

it("accepts a sortable date-time field", () => {
  const registration = jobWith(created);

  expect(() => checkRecordPorts([fleet({ [job]: registration })])).not.toThrow();
});

it("refuses an editable date-time field", () => {
  const registration = {
    ...ownReading,
    editableFields: ["createdAt"],
    port: {
      ...jobWith(created).port,
      object: jobObject,
    },
  };

  expect(() => checkRecordPorts([fleet({ [job]: registration })])).toThrow(
    new Error(
      "Module acme.fleet: record type acme.fleet.Job field createdAt is a date-time field, which cannot be in editableFields.",
    ),
  );
});

it("refuses a sensitive date-time field", () => {
  const { port } = jobWith(created);
  const registration = {
    ...scoped,
    permissions: { ...scoped.permissions, sensitiveFields: ["createdAt"] },
    port,
  };

  expect(() => checkRecordPorts([fleet({ [job]: registration })])).toThrow(
    new Error(
      "Module acme.fleet: record type acme.fleet.Job field createdAt is a date-time field, which cannot be in sensitiveFields.",
    ),
  );
});

it.for([{ location: "port" }, { location: "editable fields" }])(
  "refuses a reserved attachments field in the $location",
  ({ location }) => {
    const enabled = { ...attachmentsRegistration(location), attachments: true };
    expect(() => checkRecordPorts([fleet({ [job]: enabled })])).toThrow(
      new Error(
        "Module acme.fleet: record type acme.fleet.Job turns attachments on and names a field attachments.",
      ),
    );
  },
);

it("refuses a field that history keeps for the record's colour", () => {
  const registration = { ...jobWith(textField("recordColour", "Colour")), colour: true };

  expect(() => checkRecordPorts([fleet({ [job]: registration })])).toThrow(
    new Error(
      "Module acme.fleet: record type acme.fleet.Job turns colours on and names a field recordColour.",
    ),
  );
});

it("refuses colours on a type without a record port, which nothing could show", () => {
  expect(() => checkRecordPorts([fleet({ [job]: { ...scoped, colour: true } })])).toThrow(
    new Error("Module acme.fleet: record type acme.fleet.Job turns colours on without a port."),
  );
});

const job = "acme.fleet.Job",
  truck = "acme.fleet.Truck",
  jobObject = "acme.fleet.job" as PermissionObject;
const none = () => Promise.resolve(new Map());
const basics = { graphqlType: "RecordRow", canonicalId: (id: string) => id, loadRecords: none };
const perm = (object: string) => ({ object: object as PermissionObject, editableFields: [] });
const scoped = { ...basics, subjectsOf: none, permissions: perm(jobObject) };
const ownReading = { ...basics, readableIds: () => Promise.resolve(new Set<string>()) };
const reject = () => Promise.reject(new Error("Unexpected"));
const textField = (name: string, label: string) => ({ name, label, kind: "text" as const });
const created = { name: "createdAt", label: "Created", kind: "datetime", sortable: true } as const;
it.for([
  {
    change: { sortable: true },
    reason: "is a money formula field, which a list cannot filter, sort or group by",
  },
  {
    change: { currency: "EUR" },
    reason: "must have the kind, to, options and currency of acme.fleet.Truck's price",
  },
] as const)("refuses a money formula field that $reason", ({ change, reason }) => {
  const pricedTruck = {
    ...truckRegistration,
    port: { ...truckPort, fields: [...truckPort.fields, price] },
  };
  const registration = jobWith(truckLink, { ...price, formula: "truck.price", ...change });
  const storage = { ...jobStorage, expressions: { price: sql`0` } };
  const priced = { ...registration, port: { ...registration.port, storage } };

  expect(() => checkRecordPorts([fleet({ [job]: priced, [truck]: pricedTruck })])).toThrow(
    new Error(`Module acme.fleet: record type acme.fleet.Job field price ${reason}.`),
  );
});

function port(label: string, plural: string, fields: FieldDescription[]) {
  return { label, labelPlural: plural, title: fields[0]!.name, fields, list: reject, read: reject };
}
const jobPort = port("Job", "Jobs", [textField("reference", "Reference")]);
const jobRegistration = { ...scoped, port: jobPort };
const truckPort = port("Truck", "Trucks", [textField("plate", "Plate")]);
const truckRegistration = { ...scoped, permissions: perm("acme.fleet.truck"), port: truckPort };
const truckLink = { name: "truck", label: "Truck", kind: "link", to: truck } as const;
const plate = { name: "plate", label: "Plate", kind: "text", formula: "truck.plate" } as const;
const price = { name: "price", label: "Price", kind: "money", currency: "GBP" } as const;
const garageTruck = { ...truckRegistration, permissions: perm("acme.garage.truck") };
const garage = {
  id: "acme.garage",
  dependsOn: [],
  recordTypes: { "acme.garage.Truck": garageTruck } as Record<string, RecordTypeRegistration>,
};
const jobs = pgTable("jobs", {
  id: uuid(),
  reference: text(),
  costMinor: text(),
  costCurrency: text(),
  expenseMinor: text(),
  billingCurrency: text(),
  fields: customFieldsColumn(),
});
const sharedProperty = {
  name: "shared",
  values: [{ value: "yes", label: "Shared", sensitive: false }],
  readRecords: none,
  expression: sql`true`,
};
const jobStorage = { table: jobs, id: jobs.id, columns: { reference: jobs.reference } };
const costColumns = { minor: jobs.costMinor, currency: jobs.costCurrency };
function editableJob(field: string) {
  const permissions = { ...scoped.permissions, editableFields: [field] };
  return { ...jobRegistration, permissions, port: { ...jobPort, storage: jobStorage } };
}
function editableMoneyJob(storage: RecordStorage, ...otherFields: FieldDescription[]) {
  const cost = { name: "cost", label: "Cost", kind: "money", currency: "company" } as const;
  const registration = jobWith(cost, ...otherFields);
  const permissions = {
    ...scoped.permissions,
    editableFields: ["cost", ...otherFields.map(({ name }) => name)],
  };
  return { ...registration, permissions, port: { ...registration.port, storage } };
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
function attachmentsRegistration(location: string) {
  return location === "port"
    ? jobWith({ name: "attachments", kind: "text", label: "Attachments" })
    : {
        ...scoped,
        permissions: { ...scoped.permissions, editableFields: ["attachments"] },
      };
}

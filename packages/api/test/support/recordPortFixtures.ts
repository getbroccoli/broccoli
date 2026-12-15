import { pgTable, text, uuid } from "@getbroccoli/sdk/db";
import {
  customFieldsColumn,
  type FieldDescription,
  type RecordTypeRegistration,
} from "@getbroccoli/sdk/records";
import type { PermissionObject } from "@getbroccoli/sdk/security";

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

/** Fixtures for testing the record port checks across their test files. */
export const recordPortFixtures = {
  job,
  truck,
  jobObject,
  scoped,
  ownReading,
  jobPort,
  jobRegistration,
  truckRegistration,
  garage,
  jobs,
  jobStorage,
  editableJob,
  jobWith,
  linkedJob,
  fleet,
};

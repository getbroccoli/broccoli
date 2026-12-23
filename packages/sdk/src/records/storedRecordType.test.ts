import { integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { expect, expectTypeOf, it } from "vitest";

import { type RecordStorage, recordStorage, storedRecordType } from "./index";

it("puts the property on the registration", () => {
  const property = {
    name: "shared",
    values: [
      { value: "false", label: "Unshared", sensitive: true },
      { value: "true", label: "Shared", sensitive: false },
    ],
    readRecords: () => Promise.resolve(new Map()),
    expression: {} as never,
  };
  const registered = storedRecordType({} as never, {
    storage: recordStorage({
      table: employees,
      id: employees.id,
      columns: { title: employees.title },
    }),
    permissions: PERMISSIONS,
    port: TITLE_PORT,
    subject: employees.id,
    property,
  });

  expect(registered.property).toBe(property);
});

it("refuses a property without a subject column", () => {
  const create = () =>
    storedRecordType({} as never, {
      storage: recordStorage({
        table: employees,
        id: employees.id,
        columns: { title: employees.title },
      }),
      permissions: PERMISSIONS,
      port: TITLE_PORT,
      property: {
        name: "shared",
        values: [{ value: "false", label: "Unshared", sensitive: true }],
        readRecords: () => Promise.resolve(new Map()),
        expression: {} as never,
      },
    });

  expect(create).toThrow(/employee/i);
  expect(create).toThrow(/property/i);
  expect(create).toThrow(/subject/i);
});

it("refuses a property whose values load at runtime", () => {
  expectTypeOf(() => {
    storedRecordType({} as never, {
      storage: recordStorage({
        table: employees,
        id: employees.id,
        columns: { title: employees.title },
      }),
      permissions: PERMISSIONS,
      port: TITLE_PORT,
      subject: employees.id,
      property: {
        name: "shared",
        // @ts-expect-error A stored record property names its values.
        loadValues: () => Promise.resolve([]),
        readRecords: () => Promise.resolve(new Map()),
        expression: {} as never,
      },
    });
  }).returns.toEqualTypeOf<void>();
});

it("refuses a port title missing from the storage columns", () => {
  const create = () =>
    storedRecordType({} as never, {
      storage: recordStorage({
        table: employees,
        id: employees.id,
        columns: { name: employees.name },
      }),
      permissions: PERMISSIONS,
      port: {
        ...TITLE_PORT,
        title: "label",
        fields: [
          { name: "label", label: "Label", kind: "text" },
          { name: "name", label: "Name", kind: "text" },
        ],
      },
    });

  expect(create).toThrow(/employee/i);
  expect(create).toThrow(/title/i);
  expect(create).toThrow(/label/i);
});

it("refuses an id column from another table", () => {
  const storage = {
    table: employees,
    id: departments.id,
    columns: { title: employees.title },
  } as unknown as RecordStorage;
  const create = () =>
    storedRecordType({} as never, {
      storage,
      permissions: PERMISSIONS,
      port: TITLE_PORT,
    });

  expect(create).toThrow(/employee/i);
  expect(create).toThrow(/id/i);
  expect(create).toThrow(/table/i);
});

it("refuses a non-uuid id column", () => {
  const create = () =>
    storedRecordType({} as never, {
      storage: recordStorage({
        table: textIds,
        id: textIds.id,
        columns: { title: textIds.title },
      }),
      permissions: PERMISSIONS,
      port: TITLE_PORT,
    });

  expect(create).toThrow(/employee/i);
  expect(create).toThrow(/id/i);
  expect(create).toThrow(/uuid/i);
});

it("refuses a storage column from another table", () => {
  const storage = {
    table: employees,
    id: employees.id,
    columns: { title: employees.title, details: departments.details },
  } as unknown as RecordStorage;
  const create = () =>
    storedRecordType({} as never, {
      storage,
      permissions: PERMISSIONS,
      port: {
        ...TITLE_PORT,
        fields: [
          { name: "title", label: "Title", kind: "text" },
          { name: "details", label: "Details", kind: "text" },
        ],
      },
    });

  expect(create).toThrow(/employee/i);
  expect(create).toThrow(/column/i);
  expect(create).toThrow(/table/i);
});

it("refuses a subject column from another table", () => {
  const create = () =>
    storedRecordType({} as never, {
      storage: recordStorage({
        table: employees,
        id: employees.id,
        columns: { title: employees.title },
      }),
      permissions: PERMISSIONS,
      port: TITLE_PORT,
      subject: departments.ownerId,
    });

  expect(create).toThrow(/employee/i);
  expect(create).toThrow(/subject/i);
  expect(create).toThrow(/table/i);
});

it("refuses a non-uuid subject column", () => {
  const create = () =>
    storedRecordType({} as never, {
      storage: recordStorage({
        table: employees,
        id: employees.id,
        columns: { title: employees.title },
      }),
      permissions: PERMISSIONS,
      port: TITLE_PORT,
      subject: employees.notes,
    });

  expect(create).toThrow(/employee/i);
  expect(create).toThrow(/subject/i);
  expect(create).toThrow(/uuid/i);
});

it("refuses money columns", () => {
  const create = () =>
    storedRecordType({} as never, {
      storage: recordStorage({
        table: employees,
        id: employees.id,
        columns: { title: employees.title },
        money: {
          cost: { minor: employees.costMinor, currency: employees.costCurrency },
        },
      }),
      permissions: PERMISSIONS,
      port: {
        ...TITLE_PORT,
        fields: [
          { name: "title", label: "Title", kind: "text" },
          { name: "cost", label: "Cost", kind: "money" },
        ],
      },
    });

  expect(create).toThrow(/employee/i);
  expect(create).toThrow(/money/i);
  expect(create).toThrow(/not supported|unsupported/i);
});

const PERMISSIONS = { object: "employee", editableFields: [] } as const;

const TITLE_PORT = {
  label: "Employee",
  labelPlural: "Employees",
  title: "title",
  fields: [{ name: "title", label: "Title", kind: "text" }],
} as const;

const employees = pgTable("test_employees", {
  id: uuid("id").primaryKey(),
  title: text("title").notNull(),
  name: text("name").notNull(),
  notes: text("notes"),
  costMinor: integer("cost_minor"),
  costCurrency: text("cost_currency"),
});

const textIds = pgTable("test_text_ids", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
});

const departments = pgTable("test_departments", {
  id: uuid("id").primaryKey(),
  details: text("details"),
  ownerId: uuid("owner_id"),
});

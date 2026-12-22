import { integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { expect, it } from "vitest";

import { type RecordStorage, recordStorage, storedRecordType } from "./index";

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

it("refuses a nullable title column", () => {
  const create = () =>
    storedRecordType({} as never, {
      storage: recordStorage({
        table: looseTitles,
        id: looseTitles.id,
        columns: { title: looseTitles.title },
      }),
      permissions: PERMISSIONS,
      port: TITLE_PORT,
    });

  expect(create).toThrow(/employee/i);
  expect(create).toThrow(/title/i);
  expect(create).toThrow(/null/i);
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

const looseTitles = pgTable("test_loose_titles", {
  id: uuid("id").primaryKey(),
  title: text("title"),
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

import {
  bigint,
  char,
  date,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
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

it("refuses a uuid, enum, numeric or date title column", () => {
  for (const column of [
    oddTitles.asUuid,
    oddTitles.asEnum,
    oddTitles.asNumeric,
    oddTitles.asDate,
  ]) {
    const create = () =>
      storedRecordType({} as never, {
        storage: recordStorage({
          table: oddTitles,
          id: oddTitles.id,
          columns: { title: column },
        }),
        permissions: PERMISSIONS,
        port: TITLE_PORT,
      });

    expect(create).toThrow(/employee/i);
    expect(create).toThrow(/title/i);
    expect(create).toThrow(/text/i);
  }
});

it("accepts a varchar or char title column", () => {
  for (const column of [oddTitles.asVarchar, oddTitles.asChar]) {
    expect(() =>
      storedRecordType({} as never, {
        storage: recordStorage({
          table: oddTitles,
          id: oddTitles.id,
          columns: { title: column },
        }),
        permissions: PERMISSIONS,
        port: TITLE_PORT,
      }),
    ).not.toThrow();
  }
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

it("refuses a datetime field stored in a string timestamp column", () => {
  const create = () =>
    storedRecordType({} as never, {
      storage: recordStorage({
        table: measures,
        id: measures.id,
        columns: { title: measures.title, at: measures.at },
      }),
      permissions: PERMISSIONS,
      port: {
        ...TITLE_PORT,
        fields: [
          { name: "title", label: "Title", kind: "text" },
          { name: "at", label: "At", kind: "datetime" },
        ],
      },
    });

  expect(create).toThrow(/employee/i);
  expect(create).toThrow(/at/i);
  expect(create).toThrow(/custom record type/i);
});

it("refuses a date field stored in a timestamp column", () => {
  const create = () =>
    storedRecordType({} as never, {
      storage: recordStorage({
        table: measures,
        id: measures.id,
        columns: { title: measures.title, due: measures.at },
      }),
      permissions: PERMISSIONS,
      port: {
        ...TITLE_PORT,
        fields: [
          { name: "title", label: "Title", kind: "text" },
          { name: "due", label: "Due", kind: "date", sortable: true },
        ],
      },
    });

  expect(create).toThrow(/employee/i);
  expect(create).toThrow(/due/i);
  expect(create).toThrow(/custom record type/i);
});

it("refuses a text or choice field on an enum, bigint, timestamp or array column", () => {
  const note = (kind: "text" | "choice") =>
    kind === "text"
      ? { name: "note", label: "Note", kind }
      : { name: "note", label: "Note", kind, options: [{ id: "ok", label: "Ok" }] };
  for (const column of [
    unordered.mood,
    unordered.big,
    unordered.exact,
    unordered.at,
    unordered.when,
    unordered.tags,
  ]) {
    for (const kind of ["text", "choice"] as const) {
      const create = () =>
        storedRecordType({} as never, {
          storage: recordStorage({
            table: unordered,
            id: unordered.id,
            columns: { title: unordered.title, note: column },
          }),
          permissions: PERMISSIONS,
          port: {
            ...TITLE_PORT,
            fields: [{ name: "title", label: "Title", kind: "text" }, note(kind)],
          },
        });

      expect(create).toThrow(/employee/i);
      expect(create).toThrow(/note/i);
      expect(create).toThrow(/custom record type/i);
    }
  }
});

it("accepts a number field on a bigint column", () => {
  expect(() =>
    storedRecordType({} as never, {
      storage: recordStorage({
        table: unordered,
        id: unordered.id,
        columns: { title: unordered.title, hours: unordered.big },
      }),
      permissions: PERMISSIONS,
      port: {
        ...TITLE_PORT,
        fields: [
          { name: "title", label: "Title", kind: "text" },
          { name: "hours", label: "Hours", kind: "number" },
        ],
      },
    }),
  ).not.toThrow();
});

it("refuses a numeric column for a number field", () => {
  const create = () =>
    storedRecordType({} as never, {
      storage: recordStorage({
        table: measures,
        id: measures.id,
        columns: { title: measures.title, hours: measures.hours },
      }),
      permissions: PERMISSIONS,
      port: {
        ...TITLE_PORT,
        fields: [
          { name: "title", label: "Title", kind: "text" },
          { name: "hours", label: "Hours", kind: "number" },
        ],
      },
    });

  expect(create).toThrow(/employee/i);
  expect(create).toThrow(/hours/i);
  expect(create).toThrow(/custom record type/i);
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

const measures = pgTable("test_measures", {
  id: uuid("id").primaryKey(),
  title: text("title").notNull(),
  hours: numeric("hours"),
  at: timestamp("at", { mode: "string" }),
});

const rowMood = pgEnum("row_mood", ["ok", "bad"]);

const unordered = pgTable("test_unordered", {
  id: uuid("id").primaryKey(),
  title: text("title").notNull(),
  mood: rowMood("mood"),
  big: bigint("big", { mode: "number" }),
  exact: bigint("exact", { mode: "bigint" }),
  at: timestamp("at", { mode: "string" }),
  when: timestamp("when", { mode: "date" }),
  tags: text("tags").array(),
});

const titleMood = pgEnum("title_mood", ["ok", "bad"]);

const oddTitles = pgTable("test_odd_titles", {
  id: uuid("id").primaryKey(),
  asUuid: uuid("as_uuid").notNull(),
  asEnum: titleMood("as_enum").notNull(),
  asNumeric: numeric("as_numeric").notNull(),
  asDate: date("as_date", { mode: "string" }).notNull(),
  asVarchar: varchar("as_varchar", { length: 20 }).notNull(),
  asChar: char("as_char", { length: 8 }).notNull(),
});

const departments = pgTable("test_departments", {
  id: uuid("id").primaryKey(),
  details: text("details"),
  ownerId: uuid("owner_id"),
});

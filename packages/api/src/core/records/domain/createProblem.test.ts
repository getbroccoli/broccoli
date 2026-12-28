import { pgTable, text, uuid } from "@getbroccoli/sdk/db";
import { recordStorage, type RecordTypeRegistration } from "@getbroccoli/sdk/records";
import { expect, it } from "vitest";

import { createProblem } from "./createProblem";

const table = pgTable("laptops", { id: uuid("id").primaryKey(), name: text("name") });

const storage = recordStorage({ table, id: table.id, columns: { name: table.name } });

const laptop = (fields: string[]) =>
  ({
    create: { fields },
    port: {
      storage,
      fields: [
        { name: "name", label: "Name", kind: "text" },
        { name: "colour", label: "Colour", kind: "text" },
        { name: "price", label: "Price", kind: "money" },
        { name: "createdAt", label: "Created", kind: "datetime" },
      ],
    },
  }) as unknown as RecordTypeRegistration;

it("accepts fields with a column", () => {
  expect(createProblem(laptop(["name"]))).toBeNull();
});

it("needs storage to create records in", () => {
  const { port, ...rest } = laptop(["name"]);

  expect(createProblem({ ...rest, port: { ...port, storage: undefined } } as never)).toBe(
    "declares create, so its port must declare storage",
  );
});

it.for([
  { field: "size", problem: "which is not one of its fields" },
  { field: "createdAt", problem: "which nobody can fill in" },
  { field: "colour", problem: "which has no column in its storage" },
  { field: "price", problem: "which has no column in its storage" },
])("refuses to create records with $field, $problem", ({ field, problem }) => {
  expect(createProblem(laptop(["name", field]))).toBe(`creates records with ${field}, ${problem}`);
});

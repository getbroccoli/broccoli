import { buildSchema } from "graphql";
import { expect, it } from "vitest";
import { z } from "zod";

import { library } from "#test/support";
import { createOperationCatalogue } from "./catalogue";

it("lists every query, mutation and page action by name and kind", () => {
  expect([...library.catalogue.values()].map(({ name, kind }) => [name, kind])).toEqual([
    ["books", "read"],
    ["book", "read"],
    ["today", "read"],
    ["books.lend", "write"],
    ["books.lendMany", "write"],
    ["close", "write"],
    ["shelves.move", "write"],
  ]);
});

it("refuses a page action named like a mutation", () => {
  const schema = buildSchema(`
    type Query { unused: Boolean }
    type Mutation { shelves: Shelves! }
    type Shelves { move: Boolean! }
  `);

  expect(() =>
    createOperationCatalogue(schema, { "shelves.move": { params: z.object({}) } }),
  ).toThrow("Two operations are named shelves.move");
});

it("tells an agent when a page action runs", () => {
  const catalogue = createOperationCatalogue(buildSchema("type Query { unused: Boolean }"), {
    "shelves.move": {
      params: z.object({ shelfId: z.string() }),
      shownWhen: {
        recordType: "shelves.shelf",
        recordIdParam: "shelfId",
        field: "status",
        values: ["OPEN", "FULL"],
      },
    },
  });

  expect(catalogue.get("shelves.move")!.description).toBe(
    "The move button of a page in the shelves module. Runs only while status of the shelves.shelf in shelfId is OPEN or FULL.",
  );
});

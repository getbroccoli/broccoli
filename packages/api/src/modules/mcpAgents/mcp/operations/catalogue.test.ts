import { buildSchema } from "graphql";
import { expect, it } from "vitest";
import { z } from "zod";

import type { FileOperation } from "../../../../core/files";
import { library } from "#test/support";
import { createOperationCatalogue } from "./catalogue";

it("lists every query, mutation and page action by name and kind", () => {
  expect([...library.catalogue.values()].map(({ name, kind }) => [name, kind])).toEqual([
    ["books", "read"],
    ["book", "read"],
    ["today", "read"],
    ["records", "read"],
    ["books.lend", "write"],
    ["books.lendMany", "write"],
    ["records.create", "write"],
    ["close", "write"],
    ["shelves.move", "write"],
  ]);
});

it("lists file operations by name and kind", () => {
  const catalogue = createOperationCatalogue(buildSchema("type Query { unused: Boolean }"), {}, [
    uploadOperation("documents.upload"),
    downloadOperation("documents.download"),
  ]);

  expect([...catalogue.values()].map(({ name, kind }) => [name, kind])).toEqual([
    ["unused", "read"],
    ["documents.upload", "write"],
    ["documents.download", "read"],
  ]);
});

it("refuses a file operation named like a mutation", () => {
  const schema = buildSchema(`
    type Query { unused: Boolean }
    type Mutation { shelves: Shelves! }
    type Shelves { move: Boolean! }
  `);

  expect(() => createOperationCatalogue(schema, {}, [uploadOperation("shelves.move")])).toThrow(
    "Two operations are named shelves.move",
  );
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

function uploadOperation(name: string): FileOperation {
  return {
    source: "file_upload",
    name,
    kind: "write",
    description: "Uploads a document.",
    values: z.object({}),
    returns: "document { id }",
    maxBytes: 5 * 1024 * 1024,
    run: () => Promise.resolve({}),
  };
}

function downloadOperation(name: string): FileOperation {
  return {
    source: "file_download",
    name,
    kind: "read",
    description: "Downloads a document.",
    values: z.object({}),
    run: () =>
      Promise.resolve({ name: "file.txt", mimeType: "text/plain", content: Buffer.alloc(0) }),
  };
}

import { expect, it } from "vitest";

import { library } from "#test/support";
import { createOperationSearch } from "./search";

const search = createOperationSearch(library.catalogue, library.recordTypes);

it("words find the operation whose name and description hold most of them first", () => {
  expect(namesOf("lending a book to a member")[0]).toBe("books.lend");
});

it("words the app doesn't know find nothing", () => {
  expect(namesOf("payroll")).toEqual([]);
});

it("a list of records finds how to read them", () => {
  expect(search("list all shelves")[0]).toMatchObject({
    name: "records",
    description: 'Reads Shelves, with recordType "library.Shelf".',
  });
});

it("a list of built-in records is named as records takes it", () => {
  const shelves = library.recordTypes["library.Shelf"];
  const searchBuiltIn = createOperationSearch(library.catalogue, { shelf: shelves });

  expect(searchBuiltIn("list all shelves")[0]?.description).toContain('recordType "SHELF"');
});

it("a type its caller may create finds how to create one", () => {
  expect(search("add a shelf", new Set(["library.Shelf"]))[0]).toMatchObject({
    name: "records.create",
    description:
      'Creates a record of Shelves, with recordType "library.Shelf" and valuesJson holding any of floor, label.',
  });
});

it("a type its caller may not create finds no create for it", () => {
  const descriptions = search("add a shelf").map(({ description }) => description);
  expect(descriptions.join()).not.toContain("Creates a record of Shelves");
});

it("what a listed record holds finds the list and how to ask for it", () => {
  const [found] = search("sequels of a book");
  expect(found?.name).toBe("books");
  expect(found?.description).toContain(
    "edges { node { id sequels(until: Date!) { id title author { id name } } } } pageInfo { hasNextPage endCursor }",
  );
});

it("a list comes before what its records hold", () => {
  expect(search("list the books")[0]?.description).toBe("The books on the shelves.");
});

it("asking to see everything finds the reads alone", () => {
  const kinds = search("show me everything").map(({ kind }) => kind);
  expect(new Set(kinds)).toEqual(new Set(["read"]));
});

function namesOf(query: string) {
  return search(query).map(({ name }) => name);
}

import { expect, it } from "vitest";

import { library } from "#test/support";
import { createOperationSearch } from "./search";

const search = createOperationSearch(library.catalogue);

it("an exact name finds that operation alone", () => {
  expect(namesOf(" books.lend ")).toEqual(["books.lend"]);
});

it("words find the operation whose name and description hold most of them first", () => {
  expect(namesOf("lending a book to a member")[0]).toBe("books.lend");
});

it("words the app doesn't know find nothing", () => {
  expect(namesOf("payroll")).toEqual([]);
});

function namesOf(query: string) {
  return search(query).map(({ name }) => name);
}

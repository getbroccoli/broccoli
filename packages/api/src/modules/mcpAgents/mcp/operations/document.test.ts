import { print } from "graphql";
import { describe, expect, it, test } from "vitest";

import { library } from "#test/support";
import { operationDocument } from "./document";

describe("without fields", () => {
  it("reads the plain fields two levels deep, without pages inside a page", () => {
    expect(documentOf("books", { first: 5 })).toBe(
      "query ($first: Int) { books(first: $first) { edges { node { id title author { id name } } } hasMore } }",
    );
  });

  it("reads a refusal's fields once when two refusals give them different types", () => {
    expect(documentOf("books.lend", { id: "b1" })).toContain(
      "error { __typename ... on LentError { message until } ... on FieldsError { message } }",
    );
  });
});

describe("with the agent's fields", () => {
  it("adds the id of each record it reads", () => {
    expect(documentOf("book", { id: "b1" }, "title author { name }")).toBe(
      "query ($id: ID!) { book(id: $id) { id title author { id name } } }",
    );
  });

  it("still reads why a write was refused and which records it names", () => {
    const document = documentOf("books.lendMany", { ids: ["b1"], holder: "m1" }, "__typename");

    expect(document).toContain(
      "saved { id } refusedIds skipped { book { id } } error { __typename",
    );
  });

  it("reads its own error in place of the agent's, which may miss how a union is read", () => {
    const document = documentOf("books.lend", { id: "b1" }, "book { title } error { message }");

    expect(document).toContain("book { id title }");
    expect(document).toContain("error { __typename ... on LentError { message until }");
  });

  it("names only the missing value when no fields were asked for", () => {
    expect(() => documentOf("book", {})).toThrow(/is required, but it was not provided\.$/);
  });

  it("says what the operation returns when a field is unknown", () => {
    expect(() => documentOf("book", { id: "b1" }, "edges { node { id } }")).toThrow(
      /Cannot query field "edges" on type "Book".*Returns Book\ntype Book \{\n {2}id: ID!/s,
    );
  });

  test.for([
    ["a second operation", "title } query { today", "fields takes one selection"],
    ["a fragment definition", "{ title } fragment A on Book { id }", "fields takes one selection"],
    ["a named fragment", "...A", "fields can't use a named fragment"],
    ["a directive", "title @include(if: true)", "fields can't use directives"],
    ["a variable", "history(year: $id)", "fields can't use variables"],
    ["a page over the limit", "reviews(first: 201) { edges { node { id } } }", "first is at most"],
    ["an unknown field", "isbn", 'Cannot query field "isbn"'],
    ["a selection too deep", deepSelection(11), "exceeds the maximum depth"],
    ["too many fields", "title ".repeat(3000), "fields could not be read"],
  ] as const)("refuses %s", ([, fields, message]) => {
    expect(() => documentOf("book", { id: "b1" }, fields)).toThrow(message);
  });

  it("refuses fields for an operation that answers one plain value", () => {
    expect(() => documentOf("today", {}, "id")).toThrow("today answers one plain value");
  });
});

describe("the values", () => {
  it("an operation that takes only an input takes that input's values", () => {
    const { variables } = operationDocument(library.schema, library.operation("books.lend"), {
      id: "b1",
    });

    expect(variables).toEqual({ input: { id: "b1" } });
  });

  test.for([
    ["one the operation doesn't take", "book", { id: "b1", shelf: 2 }, "book takes no shelf."],
    ["one its input doesn't take", "books.lend", { id: "b1", shelf: 2 }, '"shelf" is not defined'],
    ["a missing one", "book", {}, 'argument "id" of type "ID!" is required'],
    ["one of the wrong type", "books", { status: "BURNT" }, 'does not exist in "BookStatus"'],
    ["a page over the limit", "books", { first: 201 }, "first is at most 200."],
  ] as const)("refuses %s", ([, name, values, message]) => {
    expect(() => documentOf(name, values)).toThrow(message);
  });
});

function documentOf(name: string, values: Record<string, unknown>, fields?: string) {
  const { document } = operationDocument(library.schema, library.operation(name), values, fields);
  return print(document).replaceAll(/\s+/g, " ");
}

function deepSelection(levels: number): string {
  return levels === 0 ? "id" : `author { books { ${deepSelection(levels - 1)} } }`;
}
